"use client";

import type { ReactElement, ReactNode } from "react";
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  cn,
  useToast,
} from "@schemavaults/ui";
import { Copy } from "lucide-react";
import { Nav } from "@/components/Nav";
import copyToClipboard from "@/lib/copyToClipboard";
import type { McpDiscoveryStatus } from "@/lib/mcp/endpoint";
import { MCP_TOOL_CATALOG } from "@/lib/mcp/tool-catalog";

export interface McpClientViewProps {
  mcpUrl: string;
  discovery: McpDiscoveryStatus;
  /** Suggested server name for Claude Code, e.g. "acme-mail". */
  serverName: string;
  /** Suggested connector name for claude.ai, e.g. "Acme Mail". */
  connectorName: string;
  apiServerId: string;
  authServerUrl: string | null;
}

const CLAUDE_AI_CALLBACK_URL = "https://claude.ai/api/mcp/auth_callback";

/** A value shown in monospace with a copy button. */
function CopyableValue({
  value,
  label,
}: {
  value: string;
  label: string;
}): ReactElement {
  const { toast } = useToast();

  async function copy() {
    try {
      await copyToClipboard(value);
      toast({ title: "Copied to clipboard", description: label });
    } catch (e: unknown) {
      console.error("Failed to copy to clipboard: ", e);
      toast({
        variant: "destructive",
        title: "Copy failed",
        description: "Could not access the clipboard. Copy the value manually.",
      });
    }
  }

  return (
    <div className="flex items-start gap-2">
      <pre
        className={cn(
          "flex-1 min-w-0",
          "rounded-md border bg-muted px-3 py-2",
          "text-sm font-mono whitespace-pre-wrap [overflow-wrap:anywhere]",
        )}
      >
        {value}
      </pre>
      <Button
        type="button"
        variant="secondary"
        size="sm"
        onClick={copy}
        className="flex items-center gap-2 shrink-0"
        aria-label={`Copy ${label}`}
      >
        <Copy className="h-4 w-4" />
        Copy
      </Button>
    </div>
  );
}

function Step({
  n,
  children,
}: {
  n: number;
  children: ReactNode;
}): ReactElement {
  return (
    <li className="flex gap-3">
      <span
        className={cn(
          "flex h-6 w-6 shrink-0 items-center justify-center rounded-full",
          "bg-primary text-primary-foreground text-xs font-semibold",
        )}
      >
        {n}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-2 text-sm">
        {children}
      </div>
    </li>
  );
}

function DiscoveryAlert({
  discovery,
  apiServerId,
  authServerUrl,
}: {
  discovery: McpDiscoveryStatus;
  apiServerId: string;
  authServerUrl: string | null;
}): ReactElement {
  if (discovery.status === "ready") {
    return (
      <p className="text-sm text-muted-foreground">
        Sign-in discovery is published at{" "}
        <a
          className="underline underline-offset-2"
          href={discovery.metadataUrl}
          target="_blank"
          rel="noreferrer"
        >
          {discovery.metadataUrl}
        </a>
        . Agents sign in through{" "}
        {authServerUrl ? <code>{authServerUrl}</code> : "the auth server"}.
        If sign-in fails, the API server <code>{apiServerId}</code> may still
        need this origin registered as one of its domains, or dynamic clients
        allowed, on the auth server.
      </p>
    );
  }
  return (
    <Alert variant="warning">
      <AlertTitle>Agents can&apos;t sign in yet</AlertTitle>
      <AlertDescription>
        {discovery.status === "missing" ? (
          <>
            <code>SCHEMAVAULTS_RESOURCE_URL</code> is not set, so this server
            doesn&apos;t tell MCP clients where to sign in. Ask whoever deploys
            the mail server to set it to the server&apos;s public origin and
            to register that origin with the API server{" "}
            <code>{apiServerId}</code> on the auth server (see{" "}
            <code>docs/mcp.md</code> in the mail-server repository).
          </>
        ) : (
          <>
            <code>SCHEMAVAULTS_RESOURCE_URL</code> is invalid:{" "}
            {discovery.message}
          </>
        )}
      </AlertDescription>
    </Alert>
  );
}

export default function McpClientView({
  mcpUrl,
  discovery,
  serverName,
  connectorName,
  apiServerId,
  authServerUrl,
}: McpClientViewProps): ReactElement {
  const addCommand = `claude mcp add --transport http --scope user ${serverName} ${mcpUrl}`;
  const projectConfig = JSON.stringify(
    { mcpServers: { [serverName]: { type: "http", url: mcpUrl } } },
    null,
    2,
  );

  return (
    <div
      className={cn(
        "w-full min-h-screen h-full",
        "flex flex-col justify-start items-stretch",
        "bg-background",
      )}
    >
      <Nav title="Connect an AI agent (MCP)" backHref="/admin" />
      <main className="flex flex-col justify-start items-stretch w-full grow flex-nowrap">
        <section
          className={cn(
            "flex flex-col w-full max-w-4xl gap-6",
            "py-4 px-4 md:px-8 lg:px-16 xl:px-24",
          )}
        >
          <p className="text-sm text-muted-foreground">
            This mail server is an MCP server. Connect Claude Code, claude.ai,
            Claude Desktop or another MCP client, and ask about your mailing
            lists, email templates, test emails and mail transports in plain
            language: &ldquo;who is on the newsletter?&rdquo;, &ldquo;show me
            the password reset email&rdquo;, &ldquo;what did the last test
            email say?&rdquo;, and have it send email once you approve it.
            Each person signs in with their own account, and only admins get
            in. Every tool only reads except <code>send_email</code>, and no
            tool changes your lists, templates, transports or settings.
          </p>

          <Card>
            <CardHeader>
              <CardTitle>MCP server URL</CardTitle>
              <CardDescription>
                Give this URL to your agent. It signs you in through OAuth on
                first use.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              <CopyableValue value={mcpUrl} label="MCP server URL" />
              <DiscoveryAlert
                discovery={discovery}
                apiServerId={apiServerId}
                authServerUrl={authServerUrl}
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Claude Code</CardTitle>
              <CardDescription>
                Runs on your machine; you sign in once per machine.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <ol className="flex flex-col gap-4">
                <Step n={1}>
                  <p>Add the server (available in all your projects):</p>
                  <CopyableValue
                    value={addCommand}
                    label="Claude Code command"
                  />
                </Step>
                <Step n={2}>
                  <p>
                    In Claude Code, run <code>/mcp</code>, select{" "}
                    <code>{serverName}</code> and sign in in the browser window
                    that opens.
                  </p>
                </Step>
                <Step n={3}>
                  <p>
                    Check it with <code>claude mcp list</code> (it shows{" "}
                    <code>✔ Connected</code>). To sign out, run{" "}
                    <code>claude mcp logout {serverName}</code>.
                  </p>
                </Step>
              </ol>
              <details className="mt-4 text-sm">
                <summary className="cursor-pointer font-medium">
                  Share it with a repository instead
                </summary>
                <div className="mt-2 flex flex-col gap-2">
                  <p className="text-muted-foreground">
                    Commit this as <code>.mcp.json</code> at the repository
                    root (it holds no secrets; everyone signs in for
                    themselves), or add the server with{" "}
                    <code>--scope project</code>:
                  </p>
                  <CopyableValue value={projectConfig} label=".mcp.json" />
                </div>
              </details>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>claude.ai, Claude Desktop and mobile</CardTitle>
              <CardDescription>
                A custom connector added on claude.ai also works in Claude
                Desktop, the mobile apps, and Claude Code signed in with the
                same account.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <ol className="flex flex-col gap-4">
                <Step n={1}>
                  <p>
                    Open <strong>Customize → Connectors</strong>, click{" "}
                    <strong>+ Add</strong>, then{" "}
                    <strong>Add custom connector</strong>. (Organization
                    owners can add it for everyone under{" "}
                    <strong>Organization settings → Connectors</strong>; each
                    member still signs in themselves.)
                  </p>
                </Step>
                <Step n={2}>
                  <p>
                    Name it <strong>{connectorName}</strong> and enter the MCP
                    server URL above.
                  </p>
                </Step>
                <Step n={3}>
                  <p>
                    For the sign-in method, choose{" "}
                    <strong>Automatic registration (DCR)</strong>. If the auth
                    server doesn&apos;t allow dynamic clients, choose{" "}
                    <strong>Your own OAuth client</strong> instead and use a
                    client registered on the auth server with this redirect
                    URI:
                  </p>
                  <CopyableValue
                    value={CLAUDE_AI_CALLBACK_URL}
                    label="claude.ai redirect URI"
                  />
                </Step>
                <Step n={4}>
                  <p>
                    Click <strong>Connect</strong> and sign in with your admin
                    account.
                  </p>
                </Step>
              </ol>
              <p className="mt-4 text-sm text-muted-foreground">
                claude.ai reaches the server from Anthropic&apos;s cloud, so
                it must be reachable from the public internet on port 443.
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Tools</CardTitle>
              <CardDescription>
                A list&apos;s members are its subscribers minus those who
                unsubscribed: exactly who a send to the list reaches. Test
                emails are the ones the test transport stored instead of
                delivering. Each tool needs the permission (scope) shown,
                which your agent asks for when you sign in.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <ul className="flex flex-col gap-3">
                {MCP_TOOL_CATALOG.map((tool) => (
                  <li key={tool.name} className="flex flex-col gap-1 text-sm">
                    <code className="font-semibold">{tool.name}</code>
                    <span className="text-muted-foreground">
                      {tool.summary}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      Requires <code>{tool.scope.scope}</code>:{" "}
                      {tool.scope.description}
                    </span>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Good to know</CardTitle>
            </CardHeader>
            <CardContent>
              <ul className="flex list-disc flex-col gap-2 pl-5 text-sm">
                <li>
                  Results contain subscribers&apos; email addresses, and test
                  emails their full content. They go to your agent&apos;s
                  model provider like anything else you give it.
                </li>
                <li>
                  <code>send_email</code> sends real email. The agent is told
                  to show you each email and ask your permission before
                  sending it, and clients that support it also show you a
                  confirmation from the mail server: nothing is sent unless
                  you accept. Leave <code>mail:send</code> unticked when you
                  sign in if the agent should only read.
                </li>
                <li>
                  A connected agent holds your admin sign-in for this mail
                  server. Sign it out when it no longer needs access.
                </li>
                <li>
                  API keys (<code>svlts_mail_pk_…</code>) don&apos;t work
                  here: they only send mail.
                </li>
                <li>
                  <code>403 Administrator access required</code> means the
                  account you signed in with isn&apos;t an admin;{" "}
                  <code>token_revoked</code> means you were signed out, so
                  sign in again.
                </li>
                <li>
                  <code>403 insufficient_scope</code> means you didn&apos;t
                  grant the tool&apos;s scope when you signed in: sign in
                  again and grant it.
                </li>
              </ul>
            </CardContent>
          </Card>
        </section>
      </main>
    </div>
  );
}
