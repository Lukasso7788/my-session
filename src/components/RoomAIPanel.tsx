export default function RoomAIPanel({ onClose, theme = "light" }: { onClose: () => void; theme?: "light" | "dark" }) {
    return (
        <section aria-label="AI Panel" className="flex h-full min-h-0 flex-col" style={{color: theme === "dark" ? "#F4F5F6" : "#20242B"}}>
            <header className="flex items-center justify-between border-b border-current/10 px-4 py-3">
                <h2 className="inline-flex items-center gap-2 text-sm font-semibold">
                    <span aria-hidden="true" className="text-base leading-none">&#10022;</span>
                    AI Panel
                </h2>
                <button type="button" aria-label="Close AI Panel" onClick={onClose}
                    className="grid h-8 w-8 place-items-center rounded-[10px] bg-current/5 text-lg hover:bg-black/10 dark:hover:bg-white/10">
                    &times;
                </button>
            </header>
            <div className="grid min-h-0 flex-1 place-items-center overflow-y-auto p-6 text-center">
                <div className="max-w-[16rem]">
                    <div className="mx-auto mb-4 grid h-14 w-14 place-items-center rounded-2xl bg-[#5286F6]/15 text-[#3566CC] dark:text-[#9BB8FF]">
                        <span aria-hidden="true" className="h-7 w-7 bg-current [mask:url(/icons/room-ai-assistant.svg)_center/contain_no-repeat]" />
                    </div>
                    <h3 className="text-lg font-semibold">Coming soon</h3>
                    <p className="mt-1.5 text-sm leading-relaxed" style={{color: theme === "dark" ? "#D6DEEB" : "#4B515C"}}>A dedicated space for AI tools in the room.</p>
                </div>
            </div>
        </section>
    );
}
