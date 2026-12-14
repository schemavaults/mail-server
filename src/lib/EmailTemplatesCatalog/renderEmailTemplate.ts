import { render } from "@react-email/render";
import type { ReactElement } from "react";
import {
  EmailTemplatesCatalog,
  type EmailTemplateId,
} from "./EmailTemplatesCatalog";

/** A catalog template as listed for callers choosing one. */
export interface EmailTemplateSummary {
  /** Usable as `message.template_id` in POST /api/send. */
  id: string;
  /** What the template is for, and the props it takes. */
  description: string;
}

/** Every template in the catalog, in catalog order. */
export async function listEmailTemplateSummaries(): Promise<
  EmailTemplateSummary[]
> {
  return await Promise.all(
    Object.values(EmailTemplatesCatalog).map(async (load) => {
      const EntryClass = await load();
      const entry = new EntryClass();
      return { id: entry.id, description: entry.description };
    }),
  );
}

/** What a send of a template carries: its rendered bodies. */
export interface RenderedEmailTemplate {
  html: string;
  text: string;
}

/**
 * Renders catalog template `templateId` with `props` to the HTML and plain
 * text bodies a send of it carries, without sending anything.
 *
 * @throws {BadEmailTemplatePropsError} when `props` do not fit the template
 * (its message says which prop, and is safe to show the caller).
 */
export async function renderEmailTemplate(
  templateId: EmailTemplateId,
  props: unknown,
): Promise<RenderedEmailTemplate> {
  const CatalogEntry = await EmailTemplatesCatalog[templateId]();
  const template = new CatalogEntry();
  // renderTemplate validates the props before rendering anything.
  const element = (await template.renderTemplate(props as never)) as ReactElement;
  const html = await render(element);
  const text = await template.renderPlainTextVersion(props as never);
  return { html, text };
}
