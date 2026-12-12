use std::{
  cell::RefCell,
  collections::{HashMap, HashSet, VecDeque},
  sync::{Arc, Mutex},
};

use cef::*;
use tauri_runtime::{UserEvent, dpi::PhysicalSize, webview::PendingWebview, window::WindowId};

use crate::{
  cef_impl::{client as browser_client, request_handler},
  compat::UriSchemeProtocolHandler,
  runtime::{CefRuntime, Message, RuntimeContext},
  webview::{AppWebview, BoundsRate, PendingInitialLoads, add_dev_tools_observer},
};

pub(crate) type SchemeProtocols = Arc<HashMap<String, Arc<Box<UriSchemeProtocolHandler>>>>;

pub(crate) enum Placement {
  Child {
    parent: cef::sys::cef_window_handle_t,
    size: PhysicalSize<u32>,
  },
  #[cfg(target_os = "linux")]
  View(crate::wayland::WindowConfig),
}

pub(crate) struct ChildPlacement {
  pub(crate) parent: cef::sys::cef_window_handle_t,
  pub(crate) size: PhysicalSize<u32>,
}

pub(crate) struct AdoptedPopup {
  pub(crate) webview: AppWebview,
  #[cfg(target_os = "linux")]
  pub(crate) native: Option<crate::wayland::NativeWindow>,
}

struct PopupTarget {
  window_id: WindowId,
  webview_id: u32,
  label: String,
  client: Option<Client>,
  uri_scheme_protocols: SchemeProtocols,
  placement: Option<Placement>,
  needs_view: bool,
  notify: Box<dyn Fn()>,
  browser: Option<Browser>,
  #[cfg(target_os = "linux")]
  native: Option<crate::wayland::NativeWindow>,
}

impl PopupTarget {
  fn ready(&self) -> bool {
    #[cfg(target_os = "linux")]
    let view_ready = !self.needs_view || self.native.is_some();
    #[cfg(not(target_os = "linux"))]
    let view_ready = !self.needs_view;

    self.browser.is_some() && view_ready
  }
}

#[derive(Default)]
struct Registry {
  targets: HashMap<String, PopupTarget>,
  awaiting_views: VecDeque<String>,
  popup_windows: HashSet<WindowId>,
}

thread_local! {
  static REGISTRY: RefCell<Registry> = RefCell::new(Registry::default());
}

pub(crate) fn target_url<T: UserEvent>(
  pending: &PendingWebview<T, CefRuntime<T>>,
) -> Option<String> {
  let url = url::Url::parse(&pending.url).ok()?;
  let blank = url.scheme() == "about" && url.path() == "blank" && url.query().is_none();

  (blank && url.fragment() == Some(pending.label.as_str())).then(|| url.as_str().to_string())
}

pub(crate) fn client_for<T: UserEvent>(
  context: &RuntimeContext<T>,
  window_id: WindowId,
  webview_id: u32,
  drag_drop_event_target: browser_client::DragDropEventTarget,
  mut pending: PendingWebview<T, CefRuntime<T>>,
) -> (Client, SchemeProtocols) {
  let uri_scheme_protocols: SchemeProtocols = Arc::new(
    pending
      .uri_scheme_protocols
      .into_iter()
      .map(|(scheme, handler)| (scheme, Arc::new(handler)))
      .collect(),
  );

  let devtools_enabled = (cfg!(debug_assertions) || cfg!(feature = "devtools"))
    && pending.webview_attributes.devtools.unwrap_or(true);

  let handlers = browser_client::TauriCefBrowserClientHandlers {
    ipc_handler: pending.ipc_handler.map(Arc::from),
    on_page_load_handler: pending.on_page_load_handler.take().map(Arc::from),
    document_title_changed_handler: pending.document_title_changed_handler.take().map(Arc::from),
    navigation_handler: pending.navigation_handler.map(Arc::from),
    address_changed_handler: None,
    new_window_handler: Some(Arc::new(|_, _| {
      tauri_runtime::webview::NewWindowResponse::Deny
    })),
    download_handler: pending.download_handler.take(),
    web_content_process_terminate_handler: None,
  };

  let client = browser_client::TauriCefBrowserClient::new(
    context.clone(),
    window_id,
    webview_id,
    pending.label.clone(),
    None,
    devtools_enabled,
    drag_drop_event_target,
    false,
    Arc::new(Mutex::new(browser_client::DragDropState::default())),
    handlers,
    context.proxy.clone(),
    context.sender.clone(),
  );

  (client, uri_scheme_protocols)
}

#[allow(clippy::too_many_arguments)]
pub(crate) fn register<T: UserEvent>(
  context: &RuntimeContext<T>,
  url: String,
  window_id: WindowId,
  webview_id: u32,
  label: String,
  client: Client,
  uri_scheme_protocols: SchemeProtocols,
  placement: Placement,
) {
  let sender = context.sender.clone();
  let proxy = context.proxy.clone();

  let notify = Box::new(move || {
    if sender.send(Message::PopupReady(window_id)).is_ok() {
      proxy.wake_up();
    }
  });

  #[cfg(target_os = "linux")]
  let needs_view = matches!(placement, Placement::View(_));
  #[cfg(not(target_os = "linux"))]
  let needs_view = false;

  REGISTRY.with_borrow_mut(|registry| {
    registry.popup_windows.insert(window_id);
    registry.targets.insert(
      url,
      PopupTarget {
        window_id,
        webview_id,
        label,
        client: Some(client),
        uri_scheme_protocols,
        placement: Some(placement),
        needs_view,
        notify,
        browser: None,
        #[cfg(target_os = "linux")]
        native: None,
      },
    );
  });
}

pub(crate) fn claim(url: &str) -> Option<(Client, Option<ChildPlacement>)> {
  REGISTRY.with_borrow_mut(|registry| {
    let target = registry.targets.get_mut(url)?;
    let client = target.client.take()?;

    let child = match target.placement.as_ref()? {
      Placement::Child { parent, size } => Some(ChildPlacement {
        parent: *parent,
        size: *size,
      }),
      #[cfg(target_os = "linux")]
      Placement::View(_) => None,
    };

    if child.is_none() {
      registry.awaiting_views.push_back(url.to_string());
    }

    Some((client, child))
  })
}

#[cfg(target_os = "linux")]
pub(crate) fn adopt_view(view: &BrowserView) -> bool {
  let claimed = REGISTRY.with_borrow_mut(|registry| {
    let url = registry.awaiting_views.pop_front()?;
    let target = registry.targets.get_mut(&url)?;

    match target.placement.take() {
      Some(Placement::View(config)) => Some((url, config, target.window_id)),
      other => {
        target.placement = other;

        None
      }
    }
  });

  let Some((url, config, window_id)) = claimed else {
    return false;
  };

  let native = crate::wayland::create_popup_window(view, config);
  let adopted = native.is_some();

  REGISTRY.with_borrow_mut(|registry| {
    if let Some(target) = registry.targets.get_mut(&url) {
      target.native = native;
    }
  });

  notify_ready(|target| target.window_id == window_id);

  adopted
}

pub(crate) fn browser_created(webview_id: u32, browser: &Browser) {
  let found = REGISTRY.with_borrow_mut(|registry| {
    let target = registry
      .targets
      .values_mut()
      .find(|target| target.webview_id == webview_id)?;

    target.browser = Some(browser.clone());

    Some(())
  });

  if found.is_some() {
    notify_ready(|target| target.webview_id == webview_id);
  }
}

fn notify_ready(matches: impl Fn(&PopupTarget) -> bool) {
  REGISTRY.with_borrow(|registry| {
    if let Some(target) = registry
      .targets
      .values()
      .find(|target| matches(target) && target.ready())
    {
      (target.notify)();
    }
  });
}

pub(crate) fn take_ready(
  window_id: WindowId,
  scheme_registry: &request_handler::SchemeRegistry,
) -> Option<AdoptedPopup> {
  let target = REGISTRY.with_borrow_mut(|registry| {
    let url = registry
      .targets
      .iter()
      .find(|(_, target)| target.window_id == window_id && target.ready())
      .map(|(url, _)| url.clone())?;

    registry.targets.remove(&url)
  })?;

  let browser = target.browser?;
  let host = browser.host()?;
  let browser_id = browser.identifier();

  {
    let mut registry = scheme_registry.lock().unwrap();

    for (scheme, handler) in target.uri_scheme_protocols.iter() {
      registry.insert(
        (browser_id, scheme.clone()),
        (target.label.clone(), handler.clone(), Arc::new(Vec::new())),
      );
    }
  }

  let devtools_protocol_handlers = Arc::new(Mutex::new(Vec::new()));
  let pending_initial_loads: PendingInitialLoads = Arc::new(Mutex::new(HashMap::new()));

  let devtools_observer_registration = Arc::new(Mutex::new(add_dev_tools_observer(
    &browser,
    devtools_protocol_handlers.clone(),
    pending_initial_loads,
  )));

  Some(AdoptedPopup {
    webview: AppWebview {
      webview_id: target.webview_id,
      label: target.label,
      browser,
      browser_id,
      host,
      uri_scheme_protocols: target.uri_scheme_protocols,
      devtools_protocol_handlers,
      devtools_observer_registration,
      listeners: Default::default(),
      bounds_rate: Some(BoundsRate::default()),
    },
    #[cfg(target_os = "linux")]
    native: target.native,
  })
}

pub(crate) fn is_popup_window(window_id: WindowId) -> bool {
  REGISTRY.with_borrow(|registry| registry.popup_windows.contains(&window_id))
}

pub(crate) fn forget_window(window_id: WindowId) {
  let orphans: Vec<PopupTarget> = REGISTRY.with_borrow_mut(|registry| {
    registry.popup_windows.remove(&window_id);

    let urls: Vec<String> = registry
      .targets
      .iter()
      .filter(|(_, target)| target.window_id == window_id)
      .map(|(url, _)| url.clone())
      .collect();

    registry.awaiting_views.retain(|url| !urls.contains(url));

    urls
      .iter()
      .filter_map(|url| registry.targets.remove(url))
      .collect()
  });

  for orphan in orphans {
    if let Some(host) = orphan.browser.as_ref().and_then(|browser| browser.host()) {
      host.close_browser(1);
    }

    #[cfg(target_os = "linux")]
    if let Some(native) = &orphan.native {
      native.force_close();
    }
  }
}
