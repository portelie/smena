#import "ViewController.h"
#import "KeychainStore.h"

@interface ScriptBridge : NSObject <WKScriptMessageHandler>
@property (nonatomic, weak) ViewController *controller;
@end

@implementation ScriptBridge

- (void)userContentController:(WKUserContentController *)userContentController didReceiveScriptMessage:(WKScriptMessage *)message {
    [self.controller handleScriptMessage:message];
}

@end

@interface ViewController () <WKNavigationDelegate, WKUIDelegate, UIScrollViewDelegate>
@property (nonatomic, strong) WKWebView *webView;
@property (nonatomic, strong) ScriptBridge *bridge;
@end

@implementation ViewController

- (void)viewDidLoad {
    [super viewDidLoad];

    UIColor *background = [UIColor colorWithRed:0.071 green:0.067 blue:0.059 alpha:1.0];
    self.view.backgroundColor = background;

    WKWebViewConfiguration *configuration = [[WKWebViewConfiguration alloc] init];
    self.bridge = [[ScriptBridge alloc] init];
    self.bridge.controller = self;
    [configuration.userContentController addScriptMessageHandler:self.bridge name:@"smena"];

    WKUserScript *nativeFlag = [[WKUserScript alloc] initWithSource:@"window.__SMENA_NATIVE__ = true;"
                                                      injectionTime:WKUserScriptInjectionTimeAtDocumentStart
                                                   forMainFrameOnly:YES];
    [configuration.userContentController addUserScript:nativeFlag];
    configuration.allowsInlineMediaPlayback = YES;
    configuration.defaultWebpagePreferences.allowsContentJavaScript = YES;
    configuration.ignoresViewportScaleLimits = NO;

    self.webView = [[WKWebView alloc] initWithFrame:self.view.bounds configuration:configuration];
    self.webView.autoresizingMask = UIViewAutoresizingFlexibleWidth | UIViewAutoresizingFlexibleHeight;
    self.webView.opaque = NO;
    self.webView.backgroundColor = background;
    self.webView.scrollView.backgroundColor = background;
    self.webView.scrollView.contentInsetAdjustmentBehavior = UIScrollViewContentInsetAdjustmentNever;
    self.webView.scrollView.delegate = self;
    self.webView.scrollView.pinchGestureRecognizer.enabled = NO;
    self.webView.scrollView.maximumZoomScale = 1.0;
    self.webView.scrollView.minimumZoomScale = 1.0;
    self.webView.scrollView.bouncesZoom = NO;
    self.webView.scrollView.zoomScale = 1.0;
    self.webView.navigationDelegate = self;
    [self.view addSubview:self.webView];

    NSURL *url = [[NSBundle mainBundle] URLForResource:@"index" withExtension:@"html" subdirectory:@"web"];
    if (!url) {
        url = [[NSBundle mainBundle] URLForResource:@"index" withExtension:@"html"];
    }
    if (url) {
        [self.webView loadFileURL:url allowingReadAccessToURL:[url URLByDeletingLastPathComponent]];
    }
}

- (UIView *)viewForZoomingInScrollView:(UIScrollView *)scrollView {
    return nil;
}

- (void)scrollViewWillBeginZooming:(UIScrollView *)scrollView withView:(UIView *)view {
    scrollView.pinchGestureRecognizer.enabled = NO;
    scrollView.zoomScale = 1.0;
}

- (UIStatusBarStyle)preferredStatusBarStyle {
    return UIStatusBarStyleLightContent;
}

- (BOOL)prefersStatusBarHidden {
    return NO;
}

- (void)handleScriptMessage:(WKScriptMessage *)message {
    if (![message.name isEqualToString:@"smena"]) {
        return;
    }
    if (![message.body isKindOfClass:[NSDictionary class]]) {
        return;
    }

    NSDictionary *body = (NSDictionary *)message.body;
    NSString *action = body[@"action"];
    if (![action isKindOfClass:[NSString class]]) {
        return;
    }

    if ([action isEqualToString:@"saveKey"]) {
        id value = body[@"value"];
        BOOL saved = NO;
        if ([value isKindOfClass:[NSString class]]) {
            saved = [KeychainStore save:(NSString *)value];
        }
        NSString *script = [NSString stringWithFormat:@"window.__smenaKeySaved && window.__smenaKeySaved(%@)", saved ? @"true" : @"false"];
        [self evaluate:script];
    } else if ([action isEqualToString:@"loadKey"]) {
        NSString *value = [KeychainStore load] ?: @"";
        NSString *script = [NSString stringWithFormat:@"window.__smenaKeyLoaded && window.__smenaKeyLoaded(%@)", [self jsString:value]];
        [self evaluate:script];
    } else if ([action isEqualToString:@"clearKey"]) {
        [KeychainStore delete];
        [self evaluate:@"window.__smenaKeySaved && window.__smenaKeySaved(true)"];
    } else if ([action isEqualToString:@"copy"]) {
        id value = body[@"value"];
        if ([value isKindOfClass:[NSString class]]) {
            [UIPasteboard generalPasteboard].string = (NSString *)value;
        }
    } else if ([action isEqualToString:@"open"]) {
        id value = body[@"value"];
        if ([value isKindOfClass:[NSString class]]) {
            NSURL *url = [NSURL URLWithString:(NSString *)value];
            if ([self isExternalURL:url]) {
                [[UIApplication sharedApplication] openURL:url options:@{} completionHandler:nil];
            }
        }
    }
}

- (BOOL)isExternalURL:(NSURL *)url {
    if (!url) {
        return NO;
    }
    NSString *scheme = url.scheme.lowercaseString;
    return [scheme isEqualToString:@"http"] || [scheme isEqualToString:@"https"];
}

- (void)webView:(WKWebView *)webView decidePolicyForNavigationAction:(WKNavigationAction *)navigationAction decisionHandler:(void (^)(WKNavigationActionPolicy))decisionHandler {
    NSURL *url = navigationAction.request.URL;
    if (!url) {
        decisionHandler(WKNavigationActionPolicyCancel);
        return;
    }
    if (url.isFileURL) {
        NSString *bundlePath = [[[NSBundle mainBundle] bundleURL] URLByStandardizingPath].path;
        NSString *targetPath = [url URLByStandardizingPath].path;
        if (bundlePath && targetPath && [targetPath hasPrefix:bundlePath]) {
            decisionHandler(WKNavigationActionPolicyAllow);
        } else {
            decisionHandler(WKNavigationActionPolicyCancel);
        }
        return;
    }
    if ([url.scheme.lowercaseString isEqualToString:@"about"]) {
        decisionHandler(WKNavigationActionPolicyAllow);
        return;
    }
    if ([self isExternalURL:url]) {
        if (navigationAction.targetFrame == nil || navigationAction.targetFrame.isMainFrame) {
            [[UIApplication sharedApplication] openURL:url options:@{} completionHandler:nil];
        }
        decisionHandler(WKNavigationActionPolicyCancel);
        return;
    }
    decisionHandler(WKNavigationActionPolicyCancel);
}

- (WKWebView *)webView:(WKWebView *)webView createWebViewWithConfiguration:(WKWebViewConfiguration *)configuration forNavigationAction:(WKNavigationAction *)navigationAction windowFeatures:(WKWindowFeatures *)windowFeatures {
    NSURL *url = navigationAction.request.URL;
    if ([self isExternalURL:url]) {
        [[UIApplication sharedApplication] openURL:url options:@{} completionHandler:nil];
    }
    return nil;
}

- (void)evaluate:(NSString *)script {
    dispatch_async(dispatch_get_main_queue(), ^{
        [self.webView evaluateJavaScript:script completionHandler:nil];
    });
}

- (NSString *)jsString:(NSString *)value {
    NSData *data = [NSJSONSerialization dataWithJSONObject:@[value] options:0 error:nil];
    if (!data) {
        return @"\"\"";
    }
    NSString *json = [[NSString alloc] initWithData:data encoding:NSUTF8StringEncoding];
    if (json.length < 2) {
        return @"\"\"";
    }
    return [json substringWithRange:NSMakeRange(1, json.length - 2)];
}


@end
