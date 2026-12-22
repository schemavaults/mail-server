"use client";

import {
  useEffect,
  useState,
  useSyncExternalStore,
  type ReactElement,
} from "react";
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  useToast,
} from "@schemavaults/ui";
import { Download, Share, SquarePlus } from "lucide-react";
import { useBranding } from "@/contexts/BrandingContext";
import { isIosDevice, isRunningInstalled } from "@/lib/pwa/browser-push";
import {
  getInstallPromptState,
  getServerInstallPromptState,
  promptToInstall,
  subscribeToInstallPrompt,
} from "@/lib/pwa/install-prompt";

type Platform = "installed" | "ios" | "other";

/**
 * Installing the app to the home screen (or desktop): the browser's own
 * install dialog where it offers one, step-by-step instructions on iOS.
 */
export default function InstallAppCard(): ReactElement {
  const { toast } = useToast();
  const branding = useBranding();
  const prompt = useSyncExternalStore(
    subscribeToInstallPrompt,
    getInstallPromptState,
    getServerInstallPromptState,
  );
  // Known after mount (the server cannot tell).
  const [platform, setPlatform] = useState<Platform | null>(null);
  useEffect(() => {
    setPlatform(
      isRunningInstalled() ? "installed" : isIosDevice() ? "ios" : "other",
    );
  }, []);

  async function install() {
    try {
      const accepted = await promptToInstall();
      if (accepted) {
        toast({
          title: "App installed",
          description: "Open it from your home screen or app list.",
        });
      }
    } catch (e: unknown) {
      console.error("Failed to show the install dialog: ", e);
    }
  }

  const appName = `${branding.name} Mail`;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Install the app</CardTitle>
        <CardDescription>
          Add {appName} to your home screen or desktop to open it like an
          app, with its own icon and window.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3 text-sm">
        {platform === "installed" || prompt.installed ? (
          <p className="text-muted-foreground">
            {prompt.installed
              ? "Installed. Open it from your home screen or app list."
              : "You are using the installed app."}
          </p>
        ) : prompt.available ? (
          <div>
            <Button onClick={install}>
              <Download className="h-4 w-4" />
              Install app
            </Button>
          </div>
        ) : platform === "ios" ? (
          <ol className="list-decimal pl-5 flex flex-col gap-1 text-muted-foreground">
            <li>
              Open this page in Safari, then tap{" "}
              <Share className="inline h-4 w-4 align-text-bottom" />{" "}
              <span className="font-medium text-foreground">Share</span>.
            </li>
            <li>
              Tap{" "}
              <SquarePlus className="inline h-4 w-4 align-text-bottom" />{" "}
              <span className="font-medium text-foreground">
                Add to Home Screen
              </span>
              , then <span className="font-medium text-foreground">Add</span>.
            </li>
            <li>
              Open {appName} from your Home Screen, sign in if you need to,
              then go to{" "}
              <span className="font-medium text-foreground">
                Push notifications &amp; app install
              </span>{" "}
              in your account menu and turn notifications on there — iPhone
              and iPad deliver notifications to installed apps only.
            </li>
          </ol>
        ) : platform === "other" ? (
          <p className="text-muted-foreground">
            Use your browser&apos;s install option: the install icon in the
            address bar, or{" "}
            <span className="font-medium text-foreground">Install app</span> /{" "}
            <span className="font-medium text-foreground">
              Add to Home screen
            </span>{" "}
            in its menu. Some browsers (such as Firefox on desktop) cannot
            install apps; notifications still work in the browser.
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}
