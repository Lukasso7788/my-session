import type { CSSProperties } from "react";

const snowflakeMask: CSSProperties = {
    mask: 'url("/icons/room-theme-winter.svg") center / contain no-repeat',
};

export default function WinterWordmark() {
    return (
        <span className="inline-flex items-center gap-[0.16em] whitespace-nowrap">
            MySession
            <span
                aria-hidden="true"
                className="inline-block h-[0.49em] w-[0.49em] shrink-0 self-start mt-[0.21em] bg-[#5286F6]"
                style={snowflakeMask}
            />
        </span>
    );
}
