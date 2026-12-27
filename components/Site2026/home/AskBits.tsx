"use client";

import { useAskWha } from "../ask/use-ask-wha";
import { ArrowRight, Sparkle } from "../icons";

// The two Ask WHA entry points on the home page that need the browser: the
// big cycling prompt in the hero and the "Just say it" chips.

const PROMPTS = [
  "something fun to do tonight",
  "a photographer for a family shoot",
  "free things to do with kids",
  "a barber near me",
];

export function AskHeroButton() {
  const openAsk = useAskWha((s) => s.openAsk);
  return (
    <button
      type="button"
      onClick={() => openAsk()}
      className="s26-lift flex h-[60px] items-center gap-3.5 rounded-full border border-white/20 bg-white/[0.08] pl-5 pr-2 text-left text-white backdrop-blur-[10px] md:h-[68px] md:pl-6 md:pr-2.5">
      <span className="flex text-wha-blue-soft">
        <Sparkle />
      </span>
      <span className="h-[26px] flex-1 overflow-hidden text-[15px] text-[#DCE5F5] md:text-[17px]">
        <span className="sr-only">Ask WHA anything</span>
        <span aria-hidden="true" className="s26-cyc flex flex-col">
          {[...PROMPTS, PROMPTS[0]].map((p, i) => (
            <span key={i} className="block h-[26px] truncate">
              Ask WHA: {p}
            </span>
          ))}
        </span>
      </span>
      <span className="flex h-11 items-center gap-2 rounded-full bg-white px-5 font-bold text-wha-navy md:h-[50px] md:px-[22px]">
        Ask <ArrowRight />
      </span>
    </button>
  );
}

export function AskChips({ chips }: { chips: string[] }) {
  const openAsk = useAskWha((s) => s.openAsk);
  return (
    <div className="relative flex flex-wrap gap-3">
      {chips.map((c) => (
        <button
          key={c}
          type="button"
          onClick={() => openAsk(c)}
          className="s26-lift h-[50px] rounded-full border-[1.5px] border-white/30 bg-white/[0.06] px-5 text-[15px] font-bold text-white">
          {c}
        </button>
      ))}
    </div>
  );
}
