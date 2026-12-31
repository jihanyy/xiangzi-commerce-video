import { useQuery } from "@tanstack/react-query";
import defaults from "../../../../backend/internal/app/hotel_operations.json";
import { appQueryClient } from "@/lib/query-client";
import { http } from "@/services/api/request";

export type HotelKind = "starter" | "guest" | "assistant" | "notice" | "template" | "rule";
export type HotelContent = {
    id: string;
    kind: HotelKind;
    title: string;
    enabled: boolean;
    order: number;
    description?: string;
    prompt?: string;
    cover?: string;
    channel?: "朋友圈" | "小红书";
    modelId?: string;
    styles?: string[];
    platform?: string;
    scene?: "review" | "incident";
    link?: string;
    publishedOn?: string;
    starts?: string;
    ends?: string;
    categories?: string;
    cases?: string;
    screenshots?: string[];
    steps?: string;
    answer?: string;
    maxSteps?: number;
    maxTasks?: number;
    maxSkills?: number;
    maxTools?: number;
    maxMinutes?: number;
    maxImages?: number | null;
    maxSearches?: number | null;
    proposalTitle?: string;
    proposalDescription?: string;
    disabledTools?: string[];
};
export type HotelEntry = { id: string; draft?: HotelContent; published?: HotelContent; updatedAt?: string };
export type HotelCatalog = { revision: number; entries: HotelEntry[] };
export type HotelAction = "draft" | "publish" | "withdraw" | "delete";
export const hotelDefaults = defaults as HotelContent[];
export const hotelKey = ["hotel-operations"];
export const hotelAdminKey = ["admin", "hotel-operations"];
export const hotelEndpoint = "/admin/hotel-operations";

export function useHotelOperations() {
    const query = useQuery(
        {
            queryKey: hotelKey,
            queryFn: () => http.get<{ items: HotelContent[] }>("/public/hotel-operations"),
            staleTime: 15000,
            retry: false,
        },
        appQueryClient,
    );
    const items = query.data?.items ?? hotelDefaults.filter((item) => item.enabled);
    const list = (kind: HotelKind) => items.filter((item) => item.kind === kind && item.enabled).sort((a, b) => a.order - b.order);
    return { list, lookup: (id: string) => items.find((item) => item.id === id), loading: query.isLoading, error: query.error };
}
export function starterCover(cover?: string) {
    if (!cover) return undefined;
    return hotelDefaults.some((item) => item.cover === cover) ? `/hotel-marketing/${cover}.webp` : cover;
}
