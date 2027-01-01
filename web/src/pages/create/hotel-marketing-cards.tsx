import { starterCover, useHotelOperations } from "@/services/api/hotel-operations";
import { useUserStore } from "@/stores/use-user-store";
import { useLayoutEffect, useRef, useState } from "react";
import type { CreationReference } from "./creation-references";

export const hotelCopywriterId = "hotel-promo-copywriter";
export type HotelChannel = "朋友圈" | "小红书";

export function hotelSkillReference(channel: HotelChannel): CreationReference {
    const id = `preset:${hotelCopywriterId}:${channel}`;
    const label = `推广文案生成器 · ${channel}`;
    return { id, nodeId: id, kind: "skill", label, title: label, active: true };
}

export function restoreHotelChannel(references?: CreationReference[]) {
    return (["朋友圈", "小红书"] as const).find((channel) => {
        const id = hotelSkillReference(channel).id;
        return references?.some((item) => item.kind === "skill" && item.id === id);
    });
}

export function HotelMarketingCards({ onSelect, disabled }: { onSelect: (prompt: string, channel?: HotelChannel) => void; disabled: boolean }) {
    const { list, lookup } = useHotelOperations();
    const presets = list("starter");
    const visitor = useUserStore((state) => !state.user);
    const example = visitor ? list("guest")[0] : undefined;
    const viewport = useRef<HTMLDivElement>(null);
    const [looping, setLooping] = useState(false);
    const enabled = lookup("assistant")?.enabled;

    useLayoutEffect(() => {
        const strip = viewport.current;
        const row = strip?.firstElementChild;
        if (!strip || !row) return;
        const measure = () => setLooping(row.clientWidth > strip.clientWidth);
        const observer = new ResizeObserver(measure);
        observer.observe(strip);
        observer.observe(row);
        return () => observer.disconnect();
    }, [enabled, presets.length]);

    if (!enabled || (!presets.length && !example)) return null;
    return (
        <section className="creation-recent-canvases" aria-label="酒店营销场景">
            {example && (
                <details className="mb-4">
                    <summary className="cursor-pointer font-medium">{example.title}</summary>
                    <div className="mt-3 whitespace-pre-wrap">
                        <button type="button" disabled={disabled} onClick={() => onSelect(example.prompt || "")}>
                            {example.prompt}
                        </button>
                        <p>{example.description}</p>
                        <ol>
                            {example.steps?.split("\n").map((step, index) => (
                                <li key={index}>{step}</li>
                            ))}
                        </ol>
                        <p>{example.answer}</p>
                        {example.proposalTitle && <strong>{example.proposalTitle}</strong>}
                        {example.proposalDescription && <p>{example.proposalDescription}</p>}
                    </div>
                </details>
            )}
            {presets.length > 0 && (
                <>
                    <div className="creation-section-heading">
                        <h2>酒店营销</h2>
                    </div>
                    <div ref={viewport} className="hotel-marketing-strip" data-looping={looping}>
                        {(looping ? [false, true] : [false]).map((duplicate) => (
                            <div className="hotel-marketing-row" key={duplicate ? "copy" : "original"} aria-hidden={duplicate || undefined} style={{ animationDuration: `${presets.length * 4.5}s` }}>
                                {presets.map(({ id, title, description, prompt, channel, cover }) => (
                                    <button
                                        type="button"
                                        key={id}
                                        disabled={disabled}
                                        className="creation-canvas-tile"
                                        tabIndex={duplicate ? -1 : undefined}
                                        onMouseDown={duplicate ? (event) => event.preventDefault() : undefined}
                                        onClick={() => onSelect(prompt || "", channel)}
                                    >
                                        {cover && <img className="creation-canvas-thumbnail object-cover" src={starterCover(cover)} alt="" />}
                                        <span className="creation-canvas-copy">
                                            <strong>{title}</strong>
                                            <small>{description}</small>
                                        </span>
                                    </button>
                                ))}
                            </div>
                        ))}
                    </div>
                </>
            )}
        </section>
    );
}
