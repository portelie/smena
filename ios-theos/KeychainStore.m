#import "KeychainStore.h"
#import <Security/Security.h>

static NSString *const kService = @"ai.capy.smena";
static NSString *const kAccount = @"capy-api-key";

@implementation KeychainStore

+ (NSDictionary *)baseQuery {
    return @{
        (__bridge id)kSecClass: (__bridge id)kSecClassGenericPassword,
        (__bridge id)kSecAttrService: kService,
        (__bridge id)kSecAttrAccount: kAccount,
    };
}

+ (BOOL)save:(NSString *)value {
    NSData *data = [value dataUsingEncoding:NSUTF8StringEncoding];
    if (!data) {
        return NO;
    }
    SecItemDelete((__bridge CFDictionaryRef)[self baseQuery]);

    NSMutableDictionary *query = [[self baseQuery] mutableCopy];
    query[(__bridge id)kSecValueData] = data;
    query[(__bridge id)kSecAttrAccessible] = (__bridge id)kSecAttrAccessibleWhenUnlockedThisDeviceOnly;
    query[(__bridge id)kSecAttrSynchronizable] = @NO;
    OSStatus status = SecItemAdd((__bridge CFDictionaryRef)query, NULL);
    return status == errSecSuccess;
}

+ (NSString *)load {
    NSMutableDictionary *query = [[self baseQuery] mutableCopy];
    query[(__bridge id)kSecReturnData] = @YES;
    query[(__bridge id)kSecMatchLimit] = (__bridge id)kSecMatchLimitOne;

    CFTypeRef item = NULL;
    OSStatus status = SecItemCopyMatching((__bridge CFDictionaryRef)query, &item);
    if (status != errSecSuccess || item == NULL) {
        return nil;
    }

    NSData *data = (__bridge_transfer NSData *)item;
    return [[NSString alloc] initWithData:data encoding:NSUTF8StringEncoding];
}

+ (void)delete {
    SecItemDelete((__bridge CFDictionaryRef)[self baseQuery]);
}

@end
