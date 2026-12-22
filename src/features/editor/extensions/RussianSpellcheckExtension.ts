import { Extension, type Editor } from "@tiptap/react";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { getLoadedSpellchecker, isRussianWordCorrect } from "@/features/editor/spellcheckEngine";

export interface SpellTypoHit {
  word: string;
  from: number;
  to: number;
  x: number;
  y: number;
}

export interface RussianSpellcheckOptions {
  enabled: boolean;
  onSelectTypo?: (hit: SpellTypoHit) => void;
}

const SPELL_KEY = new PluginKey("russianSpellcheck");
const CYRILLIC_WORD_RE = /[А-Яа-яЁё]+(?:-[А-Яа-яЁё]+)*/g;

function buildSpellDecorations(doc: ProseMirrorNode, enabled: boolean): DecorationSet {
  if (!enabled || !getLoadedSpellchecker()) return DecorationSet.empty;
  const decos: Decoration[] = [];
  doc.descendants((node, pos) => {
    if (!node.isText || !node.text) return;
    const text = node.text;
    CYRILLIC_WORD_RE.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = CYRILLIC_WORD_RE.exec(text)) !== null) {
      const word = m[0];
      if (!isRussianWordCorrect(word)) {
        decos.push(
          Decoration.inline(pos + m.index, pos + m.index + word.length, {
            class: "spell-typo",
            "data-spell-word": word,
            "data-spell-from": String(pos + m.index),
            "data-spell-to": String(pos + m.index + word.length),
            title: `Возможная опечатка: «${word}» — кликните для исправления`,
          }),
        );
      }
    }
  });
  return DecorationSet.create(doc, decos);
}

export function refreshSpellcheck(editor: Editor | null, enabled: boolean): void {
  if (!editor) return;
  editor.view.dispatch(editor.state.tr.setMeta(SPELL_KEY, { refresh: true, enabled }));
}

export const RussianSpellcheckExtension = Extension.create<RussianSpellcheckOptions>({
  name: "russianSpellcheck",

  addOptions() {
    return { enabled: true, onSelectTypo: undefined };
  },

  addProseMirrorPlugins() {
    const onSelectTypo = this.options.onSelectTypo;
    let isEnabled = this.options.enabled;

    return [
      new Plugin({
        key: SPELL_KEY,
        state: {
          init: (_, { doc }) => buildSpellDecorations(doc, isEnabled),
          apply: (tr, prev) => {
            const meta = tr.getMeta(SPELL_KEY) as { refresh?: boolean; enabled?: boolean } | undefined;
            if (meta) {
              if (typeof meta.enabled === "boolean") isEnabled = meta.enabled;
              return buildSpellDecorations(tr.doc, isEnabled);
            }
            return tr.docChanged ? buildSpellDecorations(tr.doc, isEnabled) : prev;
          },
        },
        props: {
          decorations(state) {
            return SPELL_KEY.getState(state) ?? DecorationSet.empty;
          },
          handleDOMEvents: {
            click(_view, event) {
              if (event.ctrlKey || event.metaKey || !onSelectTypo) return false;
              const target = event.target as HTMLElement | null;
              const el = target?.closest<HTMLElement>("[data-spell-word]");
              if (!el) return false;
              const word = el.getAttribute("data-spell-word") || "";
              const from = Number(el.getAttribute("data-spell-from"));
              const to = Number(el.getAttribute("data-spell-to"));
              if (!word || !Number.isFinite(from) || !Number.isFinite(to)) return false;
              const rect = el.getBoundingClientRect();
              onSelectTypo({ word, from, to, x: rect.left, y: rect.bottom + 4 });
              return false;
            },
          },
        },
      }),
    ];
  },
});
