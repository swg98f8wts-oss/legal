import { Extension } from "@tiptap/react";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { findCitationsInText } from "@/lib/citations";
import type { LawPeekRef } from "@/types/legal";

export interface LegalCitationOptions {
  onOpenCitation?: (ref: LawPeekRef) => void;
}

const CITATION_PLUGIN_KEY = new PluginKey("legalCitation");

export const LegalCitationExtension = Extension.create<LegalCitationOptions>({
  name: "legalCitation",

  addOptions() {
    return {
      onOpenCitation: undefined,
    };
  },

  addProseMirrorPlugins() {
    const onOpenCitation = this.options.onOpenCitation;

    return [
      new Plugin({
        key: CITATION_PLUGIN_KEY,
        props: {
          decorations(state) {
            const decorations: Decoration[] = [];
            state.doc.descendants((node, pos) => {
              if (!node.isText || !node.text) return;
              const matches = findCitationsInText(node.text);
              for (const m of matches) {
                const attrs: Record<string, string> = {
                  class: "legal-citation",
                  "data-citation-code": m.codeId,
                  "data-citation-article": m.articleNum,
                  title: "Ctrl+Click — открыть норму",
                };
                if (m.clauseNum) {
                  attrs["data-citation-clause"] = m.clauseNum;
                }
                decorations.push(Decoration.inline(pos + m.start, pos + m.end, attrs));
              }
            });
            return DecorationSet.create(state.doc, decorations);
          },

          handleDOMEvents: {
            click(_view, event) {
              if (!(event.ctrlKey || event.metaKey) || !onOpenCitation) return false;
              const target = event.target as HTMLElement | null;
              const el = target?.closest<HTMLElement>("[data-citation-code]");
              if (!el) return false;
              const codeId = el.getAttribute("data-citation-code");
              const articleNum = el.getAttribute("data-citation-article");
              const clauseNum = el.getAttribute("data-citation-clause") || undefined;
              if (!codeId || !articleNum) return false;

              event.preventDefault();
              event.stopPropagation();
              onOpenCitation(clauseNum ? { codeId, articleNum, clauseNum } : { codeId, articleNum });
              return true;
            },
          },
        },
      }),
    ];
  },
});
