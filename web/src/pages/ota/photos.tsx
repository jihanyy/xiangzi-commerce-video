import { App, Button } from "antd";
import { ImagePlus, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { createClientUUID } from "@/lib/client-id";
import { loadRasterImage } from "@/lib/image-raster";
import { resourceFileUrl, resourceStorageKey } from "@/services/api/resources";
import type { ReferenceImage } from "@/types/image";
import { WorkbenchAssetPicker } from "../workbench/workbench-asset-picker";

export function Photos({ label, photos, limit, onChange, disabled }: { label: string; photos: ReferenceImage[]; limit: number; onChange: (items: ReferenceImage[]) => void; disabled: boolean }) {
    const [picker, setPicker] = useState(false);
    const [loading, setLoading] = useState(false);
    const { message } = App.useApp();
    const input = useRef<HTMLInputElement>(null);
    const urls = useRef(new Set<string>());
    useEffect(() => {
        const owned = urls.current;
        return () => {
            for (const url of owned) URL.revokeObjectURL(url);
        };
    }, []);
    useEffect(() => {
        for (const url of urls.current) {
            if (photos.some((item) => item.url === url)) continue;
            URL.revokeObjectURL(url);
            urls.current.delete(url);
        }
    }, [photos]);

    async function addFiles(files: File[]) {
        if (files.length > limit - photos.length) {
            message.warning(`${label}最多 ${limit} 张`);
            return;
        }
        setLoading(true);
        const additions: ReferenceImage[] = [];
        try {
            for (const file of files) {
                if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) throw new Error("请选择 JPG、PNG 或 WebP 图片");
                const url = URL.createObjectURL(file);
                additions.push({ id: createClientUUID(), name: file.name, type: file.type, dataUrl: "", url, bytes: file.size });
                await loadRasterImage(url);
            }
            for (const item of additions) urls.current.add(item.url!);
            onChange([...photos, ...additions]);
        } catch (error) {
            for (const item of additions) URL.revokeObjectURL(item.url!);
            message.error(error instanceof Error ? error.message : "无法读取图片");
        } finally {
            setLoading(false);
        }
    }

    return (
        <div className="ota-photos">
            <div className="ota-row">
                <strong>{label}</strong>
                <small>
                    {photos.length} / {limit}
                </small>
            </div>
            <div className="ota-thumbnails">
                {photos.map((item) => (
                    <div key={item.id}>
                        <img src={item.url} alt={item.name} />
                        <button type="button" aria-label={`移除${item.name}`} disabled={disabled || loading} onClick={() => onChange(photos.filter((photo) => photo.id !== item.id))}>
                            <X size={14} />
                        </button>
                    </div>
                ))}
                {photos.length < limit && (
                    <>
                        <input
                            ref={input}
                            type="file"
                            hidden
                            multiple={limit > 1}
                            accept="image/png,image/jpeg,image/webp"
                            onChange={(event) => {
                                const files = Array.from(event.target.files ?? []);
                                event.target.value = "";
                                if (files.length) void addFiles(files);
                            }}
                        />
                        <Button disabled={disabled} loading={loading} icon={<ImagePlus size={16} />} onClick={() => input.current?.click()}>
                            上传图片
                        </Button>
                        <Button disabled={disabled || loading} onClick={() => setPicker(true)}>
                            素材库
                        </Button>
                    </>
                )}
            </div>
            {picker && (
                <WorkbenchAssetPicker
                    open
                    accept={["image"]}
                    maxCount={limit - photos.length}
                    slotName={label}
                    onClose={() => setPicker(false)}
                    onPick={(items) => {
                        const additions = items
                            .filter((item) => !photos.some((photo) => photo.id === item.resourceId))
                            .map((item) => ({
                                id: item.resourceId,
                                name: item.name,
                                type: "image",
                                dataUrl: "",
                                url: resourceFileUrl(item.resourceId),
                                storageKey: resourceStorageKey(item.resourceId),
                            }));
                        onChange([...photos, ...additions]);
                        setPicker(false);
                    }}
                />
            )}
        </div>
    );
}
