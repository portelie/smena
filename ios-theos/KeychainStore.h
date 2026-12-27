#import <Foundation/Foundation.h>

@interface KeychainStore : NSObject

+ (BOOL)save:(NSString *)value;
+ (NSString *)load;
+ (void)delete;

@end
