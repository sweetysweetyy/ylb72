import { forwardRef, type CSSProperties } from "react";
import type { DesignElement } from "@/yxel/lib/design-types";

export function elementStyle(el: DesignElement): CSSProperties {
  const s: CSSProperties = {
    position: "absolute",
    left: el.x,
    top: el.y,
    width: el.w,
    height: el.h,
    transform: el.rotation ? `rotate(${el.rotation}deg)` : undefined,
    opacity: el.opacity ?? 1,
    background: el.fill,
    boxShadow: el.shadow,
    border: el.stroke ? `${el.strokeWidth ?? 1}px solid ${el.stroke}` : undefined,
    boxSizing: "border-box",
  };
  if (el.type === "ellipse") s.borderRadius = "50%";
  if (el.type === "rect" && el.radius) s.borderRadius = el.radius;
  if (el.type === "text") {
    Object.assign(s, {
      color: el.color ?? "#111",
      fontSize: el.fontSize ?? 32,
      fontFamily: `"${el.fontFamily ?? "Inter"}", sans-serif`,
      fontWeight: el.fontWeight ?? 400,
      fontStyle: el.italic ? "italic" : "normal",
      textTransform: el.uppercase ? "uppercase" : "none",
      textAlign: el.align ?? "left",
      lineHeight: el.lineHeight ?? 1.2,
      letterSpacing: el.letterSpacing ? `${el.letterSpacing}em` : undefined,
      whiteSpace: "pre-wrap",
      overflowWrap: "break-word",
      borderRadius: el.radius,
    } satisfies CSSProperties);
  }
  return s;
}

interface Props {
  width: number;
  height: number;
  background: string;
  elements: DesignElement[];
}

/** Pure render of a design at its native pixel size. */
export const DesignCanvas = forwardRef<HTMLDivElement, Props>(function DesignCanvas(
  { width, height, background, elements },
  ref,
) {
  return (
    <div
      ref={ref}
      style={{ width, height, background, position: "relative", overflow: "hidden" }}
    >
      {elements.filter((el) => !el.hidden).map((el) => (
        <div key={el.id} style={elementStyle(el)}>
          {el.type === "text" ? el.text : null}
          {el.type === "image" && el.src ? (
            <img
              src={el.src}
              alt=""
              crossOrigin="anonymous"
              draggable={false}
              style={{ width: "100%", height: "100%", objectFit: el.fit ?? "contain", borderRadius: el.radius, pointerEvents: "none", display: "block" }}
            />
          ) : null}
        </div>
      ))}
    </div>
  );
});

export function DesignThumb(props: Props & { box: number }) {
  const scale = Math.min(props.box / props.width, props.box / props.height);
  return (
    <div style={{ width: props.width * scale, height: props.height * scale }} className="overflow-hidden rounded-md shadow-island">
      <div style={{ transform: `scale(${scale})`, transformOrigin: "0 0" }}>
        <DesignCanvas {...props} />
      </div>
    </div>
  );
}
