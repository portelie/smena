TARGET := iphone:clang:16.5:16.0
ARCHS := arm64
INSTALL_TARGET_PROCESSES := Smena

include $(THEOS)/makefiles/common.mk

APPLICATION_NAME := Smena

Smena_FILES := main.m AppDelegate.m ViewController.m KeychainStore.m
Smena_FRAMEWORKS := UIKit WebKit Security
Smena_CFLAGS := -fobjc-arc
Smena_RESOURCE_DIRS := Resources

include $(THEOS_MAKE_PATH)/application.mk
