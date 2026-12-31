import { CodeBrackets, Database, Key, OpenBook } from "iconoir-react";
import type { ComponentType, SVGProps } from "react";
import { useI18n } from "../i18n/I18nProvider";
import { Reveal } from "./Reveal";

type Icon = ComponentType<SVGProps<SVGSVGElement>>;

const ICONS: { icon: Icon; tone: string }[] = [
  { icon: CodeBrackets, tone: "gray" },
  { icon: Database, tone: "green" },
  { icon: OpenBook, tone: "orange" },
  { icon: Key, tone: "purple" },
];

export function Facts() {
  const { t } = useI18n();

  return (
    <section className="wrap facts" aria-label="Legal">
      {t.facts.map((fact, index) => {
        const { icon: IconCmp, tone } = ICONS[index] ?? ICONS[0];
        return (
          <Reveal as="article" className="fact" delay={index * 0.08} key={fact.title}>
            <span className="chip" data-tone={tone}>
              <IconCmp aria-hidden />
            </span>
            <h2 className="fact-title">{fact.title}</h2>
            <p className="fact-body">{fact.body}</p>
          </Reveal>
        );
      })}
    </section>
  );
}
