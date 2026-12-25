import { useState, type ReactNode } from "react";
import "./focusSetup.css";

type Step = { title: string; description: ReactNode; picture: ReactNode };

function SetupGuide({ title, steps, download }: { title: string; steps: Step[]; download: ReactNode }) {
    const [current, selectStep] = useState(0);
    return <div className="fs-walk">
        <div className="fs-directions">
            <h3>{title}</h3>
            <ol>
                {steps.map((step, index) => <li key={step.title}>
                    <button type="button" aria-expanded={index === current} onClick={() => selectStep(index)}>
                        <span aria-hidden="true">{index + 1}</span>{step.title}
                    </button>
                    {index === current && <p>{step.description}</p>}
                </li>)}
            </ol>
            {download}
        </div>
        <div className="fs-scene">
            <div className="fs-frame" key={current} aria-hidden="true">{steps[current].picture}</div>
            <div className="fs-pager">
                <button type="button" aria-label="Previous step" disabled={!current} onClick={()=>selectStep(current-1)}>←</button>
                <span aria-live="polite">Step {current+1} of {steps.length}</span>
                <button type="button" aria-label="Next step" disabled={current===steps.length-1} onClick={()=>selectStep(current+1)}>→</button>
            </div>
        </div>
    </div>;
}

function WindowPreview({title, children}: {title:string; children:ReactNode}) {
    return <div className="fs-pane">
        <div className="fs-window-title"><span className="fs-mark" />{title}<span>− &nbsp; □ &nbsp; ×</span></div>
        {children}
    </div>;
}

export function WindowsSteps({ installer, href }: { installer: string; href: string }) {
    return <SetupGuide title="Windows app" download={<a className="fs-guide-link" href={href}>Download for Windows ↓</a>} steps={[
        {
            title:"Open the download",
            description:<>Download the installer. Open <strong>{installer}</strong> from your browser’s downloads.</>,
            picture:<div className="fs-pane">
                <div className="fs-window-title">Downloads<span>×</span></div>
                <div className="fs-file"><span className="fs-mark" /><div><strong>{installer}</strong><small>544 MB · Completed</small></div></div>
                <div className="fs-file"><b className="fs-action">Open file</b><span>Show in folder</span></div>
            </div>
        },
        {
            title:"Run the installer",
            description:"Follow the Windows setup prompts. If you’re updating, finish your sessions and close FocusShield first.",
            picture:<WindowPreview title="FocusShield Setup">
                <div className="fs-file"><div><strong>Installing FocusShield</strong><small>Copying application files…</small><div className="fs-progress"/></div></div>
            </WindowPreview>
        },
        {
            title:"Start your first session",
            description:<>Choose the apps to block, set a duration and click <strong>Start FocusShield</strong>. For websites, <a href="#install-extension">set up the extension</a>.</>,
            picture:<WindowPreview title="FocusShield">
                <div className="fs-file"><img src="/images/fs-discord.com.png" alt=""/>Discord<span className="fs-switch"/></div>
                <div className="fs-file"><b>25 min</b><b className="fs-action">Start FocusShield</b></div>
            </WindowPreview>
        },
    ]}/>;
}

export function ExtensionSteps() {
    return <SetupGuide title="Browser extension" download={<a className="fs-guide-link" href="/downloads/focusshield-extension.zip" download>Optional extension ZIP ↓</a>} steps={[
        {
            title:"Copy the folder path",
            description:<>Open <strong>Browser extension</strong> in FocusShield and select <strong>Copy folder path</strong>. The Windows installer includes the files.</>,
            picture:<WindowPreview title="FocusShield">
                <div className="fs-file"><strong>Set up website blocking</strong></div>
                <div className="fs-file"><b className="fs-action">Copy folder path</b></div>
            </WindowPreview>
        },
        {
            title:"Enable developer mode",
            description:<>Open <code>chrome://extensions</code> in Chrome or <code>edge://extensions</code> in Edge. Enable <strong>Developer mode</strong> and click <strong>Load unpacked</strong>.</>,
            picture:<div className="fs-pane">
                <div className="fs-window-title"><code>chrome://extensions</code></div>
                <div className="fs-file">Developer mode<span className="fs-switch"/></div>
                <div className="fs-file"><b className="fs-action">Load unpacked</b></div>
            </div>
        },
        {
            title:"Select the folder",
            description:<>Paste the path and select the folder containing <code>manifest.json</code>. Check that <strong>FocusShield by MySession</strong> is enabled and the app shows a connection.</>,
            picture:<div className="fs-pane">
                <div className="fs-window-title">Select folder<span>×</span></div>
                <div className="fs-file fs-folder"><i/>browser-extension</div>
                <div className="fs-file"><b className="fs-action">Select Folder</b></div>
            </div>
        },
    ]}/>;
}
