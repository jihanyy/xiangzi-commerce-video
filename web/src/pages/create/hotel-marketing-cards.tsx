import { ChevronLeft, ChevronRight } from "lucide-react";
import { useRef } from "react";
import type { CreationReference } from "./creation-references";

export const hotelCopywriterId = "hotel-promo-copywriter";
export type HotelChannel = "朋友圈" | "小红书";

const presets: { id: string; title: string; description: string; prompt: string; channel?: HotelChannel }[] = [
    { id: "plan", title: "活动策划", description: "酒店周末推广方案", prompt: "帮我设计一套酒店周末推广内容。" },
    { id: "moments", title: "朋友圈宣传", description: "下午茶推广文案", prompt: "帮我写一条朋友圈文案，推荐我们酒店的下午茶。", channel: "朋友圈" },
    { id: "xiaohongshu", title: "小红书种草", description: "入住笔记与标题", prompt: "帮我写一篇推荐我们酒店的小红书笔记。", channel: "小红书" },
    { id: "short-video", title: "短视频脚本", description: "客房分镜与口播", prompt: "帮我写一条介绍酒店客房的短视频脚本。" },
    { id: "livestream", title: "直播话术", description: "介绍酒店房券", prompt: "帮我写一段在直播间介绍酒店房券的话术。" },
    { id: "member-group", title: "会员群推广", description: "会员专享订房优惠", prompt: "帮我写一条会员群消息，介绍会员专享的订房优惠。" },
    { id: "rewrite", title: "内容改写", description: "润色已有文案", prompt: "帮我把下面的文案改得更自然：" },
];

export function isHotelPreset(prompt: string) {
    return presets.some((preset) => preset.prompt === prompt);
}

export function hotelSkillReference(channel: HotelChannel): CreationReference {
    const id = `preset:${hotelCopywriterId}:${channel}`;
    const label = `推广文案生成器 · ${channel}`;
    return { id, nodeId: id, kind: "skill", label, title: label, active: true };
}

export function restoreHotelChannel(references?: CreationReference[]) {
    return presets.find(({ channel }) => {
        if (!channel) return false;
        const id = hotelSkillReference(channel).id;
        return references?.some((item) => item.kind === "skill" && item.id === id);
    })?.channel;
}

export function HotelMarketingCards({ onSelect, disabled }: { onSelect: (prompt: string, channel?: HotelChannel) => void; disabled: boolean }) {
    const strip = useRef<HTMLDivElement>(null);
    const scroll = (direction: number) => {
        const row = strip.current;
        if (row) row.scrollBy({ left: direction * row.clientWidth, behavior: "auto" });
    };

    return (
        <section className="creation-recent-canvases" aria-label="酒店营销场景">
            <div className="creation-section-heading">
                <h2>酒店营销</h2>
                <div className="flex gap-2">
                    <button type="button" className="creation-section-link" aria-label="上一组场景" onClick={() => scroll(-1)}>
                        <ChevronLeft aria-hidden />
                    </button>
                    <button type="button" className="creation-section-link" aria-label="下一组场景" onClick={() => scroll(1)}>
                        <ChevronRight aria-hidden />
                    </button>
                </div>
            </div>
            <div ref={strip} className="creation-canvas-strip">
                {presets.map(({ id, title, description, prompt, channel }) => (
                    <div className="creation-canvas-strip-item" key={id}>
                        <button type="button" disabled={disabled} className="creation-canvas-tile" onClick={() => onSelect(prompt, channel)}>
                            <img className="creation-canvas-thumbnail object-cover" src={`/hotel-marketing/${id}.webp`} alt="" />
                            <span className="creation-canvas-copy">
                                <strong>{title}</strong>
                                <small>{description}</small>
                            </span>
                        </button>
                    </div>
                ))}
            </div>
        </section>
    );
}
