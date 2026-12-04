use std::io::Read;
use std::path::Path;

use jni::objects::{JObject, JValue};
use jni::JNIEnv;

use crate::android_jni::clear_exception as fail;
use crate::native_error::{NativeError, NativeErrorCode};

const CHUNK_SIZE: usize = 256 * 1024;

struct Collection {
    class: &'static str,
    path: &'static str,
}

fn collection_for(mime: &str) -> Collection {
    let (class, path) = match mime.split('/').next() {
        Some("image") => ("android/provider/MediaStore$Images$Media", "Pictures/"),
        Some("video") => ("android/provider/MediaStore$Video$Media", "Movies/"),
        Some("audio") => ("android/provider/MediaStore$Audio$Media", "Music/"),
        _ => ("android/provider/MediaStore$Downloads", "Download/"),
    };
    Collection { class, path }
}

enum CopyError {
    Java(jni::errors::Error),
    Io(std::io::Error),
}

impl From<jni::errors::Error> for CopyError {
    fn from(error: jni::errors::Error) -> Self {
        Self::Java(error)
    }
}

fn copy_in_chunks(
    env: &mut JNIEnv<'_>,
    stream: &JObject<'_>,
    source: &Path,
) -> Result<(), CopyError> {
    let mut file = std::fs::File::open(source).map_err(CopyError::Io)?;
    let mut buffer = vec![0u8; CHUNK_SIZE];
    let mut signed = Vec::with_capacity(CHUNK_SIZE);
    let array = env.new_byte_array(CHUNK_SIZE as i32)?;
    loop {
        let read = file.read(&mut buffer).map_err(CopyError::Io)?;
        if read == 0 {
            return Ok(());
        }
        signed.clear();
        signed.extend(buffer[..read].iter().map(|byte| *byte as i8));
        env.set_byte_array_region(&array, 0, &signed)?;
        env.call_method(
            stream,
            "write",
            "([BII)V",
            &[
                JValue::Object(&array),
                JValue::Int(0),
                JValue::Int(read as i32),
            ],
        )?;
    }
}

fn discard(env: &mut JNIEnv<'_>, resolver: &JObject<'_>, uri: &JObject<'_>) {
    if env.exception_check().unwrap_or(false) {
        let _ = env.exception_clear();
    }
    let _ = env.call_method(
        resolver,
        "delete",
        "(Landroid/net/Uri;Ljava/lang/String;[Ljava/lang/String;)I",
        &[
            JValue::Object(uri),
            JValue::Object(&JObject::null()),
            JValue::Object(&JObject::null()),
        ],
    );
    if env.exception_check().unwrap_or(false) {
        let _ = env.exception_clear();
    }
}

pub fn save_to_media_store(
    env: &mut JNIEnv<'_>,
    activity: &JObject<'_>,
    name: &str,
    mime: &str,
    source: &Path,
) -> Result<String, NativeError> {
    let sdk = env
        .get_static_field("android/os/Build$VERSION", "SDK_INT", "I")
        .and_then(|value| value.i())
        .map_err(|error| fail(env, error))?;
    if sdk < 29 {
        return Err(NativeError::new(
            NativeErrorCode::Unsupported,
            "saving files needs Android 10 or newer",
        ));
    }

    let target = collection_for(mime);
    let mut io_failure = None;
    let result = (|| -> jni::errors::Result<String> {
        let resolver = env
            .call_method(
                activity,
                "getContentResolver",
                "()Landroid/content/ContentResolver;",
                &[],
            )?
            .l()?;
        let values = env.new_object("android/content/ContentValues", "()V", &[])?;
        for (key, value) in [
            ("_display_name", name),
            ("mime_type", mime),
            ("relative_path", target.path),
        ] {
            let key = env.new_string(key)?;
            let value = env.new_string(value)?;
            env.call_method(
                &values,
                "put",
                "(Ljava/lang/String;Ljava/lang/String;)V",
                &[JValue::Object(&key), JValue::Object(&value)],
            )?;
        }
        let collection = env
            .get_static_field(target.class, "EXTERNAL_CONTENT_URI", "Landroid/net/Uri;")?
            .l()?;
        let uri = env
            .call_method(
                &resolver,
                "insert",
                "(Landroid/net/Uri;Landroid/content/ContentValues;)Landroid/net/Uri;",
                &[JValue::Object(&collection), JValue::Object(&values)],
            )?
            .l()?;
        if uri.is_null() {
            return Err(jni::errors::Error::NullPtr(
                "MediaStore insert returned no uri",
            ));
        }
        let stream = match env.call_method(
            &resolver,
            "openOutputStream",
            "(Landroid/net/Uri;)Ljava/io/OutputStream;",
            &[JValue::Object(&uri)],
        ) {
            Ok(value) => value.l()?,
            Err(error) => {
                discard(env, &resolver, &uri);
                return Err(error);
            }
        };
        if stream.is_null() {
            discard(env, &resolver, &uri);
            return Err(jni::errors::Error::NullPtr(
                "no output stream for the download",
            ));
        }
        let copied = copy_in_chunks(env, &stream, source);
        if env.exception_check().unwrap_or(false) {
            let _ = env.exception_clear();
        }
        let closed = env.call_method(&stream, "close", "()V", &[]);
        let outcome = match (copied, closed) {
            (Ok(()), Ok(_)) => Ok(()),
            (Err(CopyError::Io(error)), _) => {
                io_failure = Some(error.to_string());
                Err(jni::errors::Error::JavaException)
            }
            (Err(CopyError::Java(error)), _) | (Ok(()), Err(error)) => Err(error),
        };
        if let Err(error) = outcome {
            discard(env, &resolver, &uri);
            return Err(error);
        }
        let column = env.new_string("_display_name")?;
        let projection = env.new_object_array(1, "java/lang/String", &column)?;
        let cursor = env
            .call_method(
                &resolver,
                "query",
                "(Landroid/net/Uri;[Ljava/lang/String;Ljava/lang/String;[Ljava/lang/String;Ljava/lang/String;)Landroid/database/Cursor;",
                &[
                    JValue::Object(&uri),
                    JValue::Object(&projection),
                    JValue::Object(&JObject::null()),
                    JValue::Object(&JObject::null()),
                    JValue::Object(&JObject::null()),
                ],
            )?
            .l()?;
        if cursor.is_null() {
            return Ok(name.to_string());
        }
        let mut saved = name.to_string();
        if env.call_method(&cursor, "moveToFirst", "()Z", &[])?.z()? {
            let value = env
                .call_method(
                    &cursor,
                    "getString",
                    "(I)Ljava/lang/String;",
                    &[JValue::Int(0)],
                )?
                .l()?;
            if !value.is_null() {
                saved = env.get_string(&value.into())?.into();
            }
        }
        env.call_method(&cursor, "close", "()V", &[])?;
        Ok(saved)
    })();
    match (result, io_failure) {
        (Ok(saved), _) => Ok(saved),
        (Err(_), Some(message)) => Err(NativeError::failed(message)),
        (Err(error), None) => Err(fail(env, error)),
    }
}
