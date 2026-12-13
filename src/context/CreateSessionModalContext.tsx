// src/context/CreateSessionModalContext.tsx
import { createContext, useContext, useState, ReactNode } from "react";
import { CreateSessionModal } from "../components/CreateSessionModal";

type CreateSessionModalContextType = {
    isOpen: boolean;
    open: () => void;
    openAt: (start: string) => void;
    close: () => void;
    onCreatedCallback: (() => void) | null;
    setOnCreatedCallback: (cb: () => void) => void;
};

const CreateSessionModalContext =
    createContext<CreateSessionModalContextType | null>(null);

export function CreateSessionModalProvider({ children }: { children: ReactNode }) {
    const previewHosting = import.meta.env.DEV && typeof window !== "undefined" &&
        new URLSearchParams(window.location.search).get("preview") === "create-hosting";
    const [isOpen, setIsOpen] = useState(previewHosting);
    const [onCreatedCallback, setOnCreatedCallbackState] =
        useState<(() => void) | null>(null);

    const [initialStart, setInitialStart] = useState("");
    const openAt = (start: string) => {
        setInitialStart(start);
        setIsOpen(true);
    };
    const open = () => openAt("");
    const close = () => setIsOpen(false);

    const setOnCreatedCallback = (cb: () => void) => {
        setOnCreatedCallbackState(() => cb);
    };

    return (
        <CreateSessionModalContext.Provider
            value={{
                isOpen,
                open,
                openAt,
                close,
                onCreatedCallback,
                setOnCreatedCallback,
            }}
        >
            {children}

            {/* ГЛОБАЛЬНАЯ модалка — рендерится один раз */}
            <CreateSessionModal
                isOpen={isOpen}
                initialStart={initialStart}
                previewHosting={previewHosting}
                onClose={close}
                onSessionCreated={onCreatedCallback || (() => { })}
            />
        </CreateSessionModalContext.Provider>
    );
}

export function useCreateSessionModal() {
    const ctx = useContext(CreateSessionModalContext);
    if (!ctx) {
        throw new Error(
            "useCreateSessionModal must be used inside CreateSessionModalProvider"
        );
    }
    return ctx;
}
