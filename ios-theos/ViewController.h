#import <UIKit/UIKit.h>
#import <WebKit/WebKit.h>

@interface ViewController : UIViewController

- (void)handleScriptMessage:(WKScriptMessage *)message;

@end
