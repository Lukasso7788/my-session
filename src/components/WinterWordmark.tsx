export default function WinterWordmark() {
    return (
        <span className="relative isolate inline-block whitespace-nowrap">
            <span
                aria-hidden="true"
                className="pointer-events-none absolute -right-[0.34em] top-1/2 -z-10 h-[1.45em] w-[1.28em] -translate-y-1/2 bg-[#9cc6e4]/55"
                style={{ mask: 'url("/icons/wordmark-winter-decoration.svg") center / contain no-repeat' }}
            />
            MySession
            <img
                src="/icons/wordmark-santa-hat.svg"
                alt=""
                draggable={false}
                className="pointer-events-none absolute -left-[0.22em] -top-[0.43em] h-[0.78em] w-[0.78em] -rotate-[28deg]"
            />
        </span>
    );
}
