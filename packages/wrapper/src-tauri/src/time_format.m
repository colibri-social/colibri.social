#import <Foundation/Foundation.h>
#include <stdbool.h>
#include <stdlib.h>
#include <string.h>

char *colibri_time_format(bool *hour12) {
	@autoreleasepool {
		NSLocale *locale = [NSLocale autoupdatingCurrentLocale];
		NSString *pattern = [NSDateFormatter dateFormatFromTemplate:@"j" options:0 locale:locale];
		NSString *identifier = [locale localeIdentifier];

		*hour12 = pattern != nil && ([pattern containsString:@"h"] || [pattern containsString:@"K"]);

		if (identifier == nil) return NULL;

		return strdup(identifier.UTF8String);
	}
}
