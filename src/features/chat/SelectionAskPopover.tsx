import { useEffect, useState, type RefObject } from "react";
import { Reply } from "iconoir-react";

interface SelectionAskPopoverProps {
  containerRef: RefObject<HTMLElement | null>;
  onAskSelection: (selectedText: string) => void;
}

interface FloatingSelection {
  text: string;
  top: number;
  left: number;
}

function closestElement(node: Node | null): Element | null {
  if (!node) return null;
  return node.nodeType === Node.ELEMENT_NODE ? (node as Element) : node.parentElement;
}

export function SelectionAskPopover({
  containerRef,
  onAskSelection,
}: SelectionAskPopoverProps) {
  const [selection, setSelection] = useState<FloatingSelection | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    function updateFromDomSelection() {
      const box = containerRef.current;
      if (!box) return;
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed || sel.rangeCount === 0) {
        setSelection(null);
        return;
      }
      const rawText = sel.toString().replace(/\s+/g, " ").trim();
      if (rawText.length < 3) {
        setSelection(null);
        return;
      }
      const range = sel.getRangeAt(0);
      const ancestor = closestElement(range.commonAncestorContainer);
      const answerHost = ancestor?.closest('[data-assistant-answer="true"]');
      if (!answerHost || !box.contains(answerHost)) {
        setSelection(null);
        return;
      }
      const rect = range.getBoundingClientRect();
      const boxRect = box.getBoundingClientRect();
      const top = Math.max(8, rect.top - boxRect.top + box.scrollTop - 40);
      const rawLeft = rect.left - boxRect.left + rect.width / 2;
      const left = Math.max(104, Math.min(boxRect.width - 104, rawLeft));
      setSelection({ text: rawText.slice(0, 1200), top, left });
    }

    function clearSelectionPopover() {
      setSelection(null);
    }

    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setSelection(null);
    }

    function onSelectionChange() {
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed || !sel.toString().trim()) {
        setSelection(null);
      }
    }

    container.addEventListener("mouseup", updateFromDomSelection);
    container.addEventListener("keyup", updateFromDomSelection);
    container.addEventListener("scroll", clearSelectionPopover, { passive: true });
    document.addEventListener("selectionchange", onSelectionChange);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      container.removeEventListener("mouseup", updateFromDomSelection);
      container.removeEventListener("keyup", updateFromDomSelection);
      container.removeEventListener("scroll", clearSelectionPopover);
      document.removeEventListener("selectionchange", onSelectionChange);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [containerRef]);

  if (!selection) return null;

  return (
    <div
      style={{ top: `${selection.top}px`, left: `${selection.left}px` }}
      className="anim-pop absolute z-30 -translate-x-1/2"
    >
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => {
          const text = selection.text;
          setSelection(null);
          window.getSelection()?.removeAllRanges();
          onAskSelection(text);
        }}
        className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2.5 text-[12px] font-medium whitespace-nowrap text-[var(--text-primary)] shadow-[var(--shadow-popover)] transition-colors hover:bg-[var(--bg-hover)]"
      >
        <Reply width={13} height={13} strokeWidth={1.6} className="shrink-0 text-[var(--text-secondary)]" />
        <span>Спросить по выделенному</span>
      </button>
    </div>
  );
}
