import "server-only";

import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "@/lib/zod-openapi";
import {
  EmailTemplatesCatalog,
  listEmailTemplateSummaries,
  renderEmailTemplate,
  type EmailTemplateId,
} from "@/lib/EmailTemplatesCatalog";
import sampleEmailTemplateProps from "@/lib/EmailTemplatesCatalog/sampleProps";
import BadEmailTemplatePropsError from "@/lib/error/BadEmailTemplatePropsError";
import {
  READ_ONLY,
  result,
  runOrFail,
  toolError,
  toolScope,
} from "./tool-helpers";

// Read-only MCP tools over the email template catalog: what each template is
// for and takes, and what it renders to. Rendering sends nothing. Both
// require `mail:templates.read` (./tool-catalog.ts).

/** Every template's ID: the `template_id` the tools accept. */
export const TEMPLATE_IDS = Object.keys(EmailTemplatesCatalog) as [
  EmailTemplateId,
  ...EmailTemplateId[],
];

const sampleProps = sampleEmailTemplateProps as Record<
  EmailTemplateId,
  Record<string, unknown>
>;

const propsObject = z.record(z.string(), z.unknown());

// ---- list_email_templates ---------------------------------------------------

const listTemplatesOutput = z.object({
  templates: z.array(
    z.object({
      template_id: z
        .string()
        .describe(
          "Pass to render_email_template; also the `template_id` of a templated send.",
        ),
      description: z
        .string()
        .describe("What the template is for, and the props it takes."),
      sample_props: propsObject.describe(
        "Example props the template renders with: render_email_template's default.",
      ),
    }),
  ),
});

// ---- render_email_template --------------------------------------------------

const renderTemplateInput = z.object({
  template_id: z
    .enum(TEMPLATE_IDS)
    .describe("The template to render, from list_email_templates."),
  props: propsObject
    .optional()
    .describe(
      "The template's props, a JSON object (list_email_templates describes each template's props and gives a sample). Omitted: the template's sample props.",
    ),
  format: z
    .enum(["both", "html", "text"])
    .default("both")
    .describe(
      "Which bodies to return: `both` (default), only the `html` or only the plain `text` (much shorter).",
    ),
});

const renderTemplateOutput = z.object({
  template_id: z.string(),
  used_sample_props: z
    .boolean()
    .describe("Whether the template's sample props were used (no `props` given)."),
  html: z
    .string()
    .nullable()
    .describe("The rendered HTML body; null when `format` is `text`."),
  text: z
    .string()
    .nullable()
    .describe("The plain text body; null when `format` is `html`."),
});

/** Registers the email template tools on `server`. */
export function registerTemplateTools(server: McpServer): void {
  const listScope = toolScope("list_email_templates");
  server.registerTool(
    "list_email_templates",
    {
      title: "List email templates",
      description:
        "Lists the email templates of this mail server: each template's ID, what it is for and the props it takes, with sample props it renders with. Render one with render_email_template.",
      outputSchema: listTemplatesOutput,
      annotations: READ_ONLY,
      scopeChallenge: listScope.scopeChallenge,
    },
    async (ctx) => {
      const refused = listScope.scopeRefusal(ctx);
      if (refused) return refused;
      const listed = await runOrFail("list_email_templates", () =>
        listEmailTemplateSummaries(),
      );
      if (!listed.ok) {
        return toolError("Failed to list the email templates. Try again later.");
      }
      return result({
        templates: listed.value.map((template) => ({
          template_id: template.id,
          description: template.description,
          sample_props: sampleProps[template.id as EmailTemplateId] ?? {},
        })),
      });
    },
  );

  const renderScope = toolScope("render_email_template");
  server.registerTool(
    "render_email_template",
    {
      title: "Render an email template",
      description:
        "Renders an email template with the props you give (or, without `props`, its sample props) to the HTML and plain text bodies an email sent with it would carry. Nothing is sent. Props that do not fit the template are reported as a tool error naming the prop.",
      inputSchema: renderTemplateInput,
      outputSchema: renderTemplateOutput,
      annotations: READ_ONLY,
      scopeChallenge: renderScope.scopeChallenge,
    },
    async ({ template_id, props, format }, ctx) => {
      const refused = renderScope.scopeRefusal(ctx);
      if (refused) return refused;

      const used_sample_props = props === undefined;
      let rendered;
      try {
        rendered = await renderEmailTemplate(
          template_id,
          props ?? sampleProps[template_id],
        );
      } catch (e: unknown) {
        if (e instanceof BadEmailTemplatePropsError) {
          return toolError(
            `${e.message} Call list_email_templates for the props '${template_id}' takes and a sample.`,
          );
        }
        console.error(`[mcp] render_email_template '${template_id}' failed: `, e);
        return toolError(`Failed to render the template '${template_id}'.`);
      }
      return result({
        template_id,
        used_sample_props,
        html: format === "text" ? null : rendered.html,
        text: format === "html" ? null : rendered.text,
      });
    },
  );
}
