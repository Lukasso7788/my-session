/** Canvas output is published only after the first filtered frame is ready. */
export async function createPrivateScreen(stream: MediaStream, strength: () => number) {
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.srcObject = stream;
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  if (!context || !("filter" in context) || !canvas.captureStream) {
    stream.getTracks().forEach(track => track.stop());
    throw new Error("Screen blur is unavailable in this browser.");
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  let output: MediaStream | undefined;
  const stop = () => {
    clearTimeout(timer);
    video.pause();
    video.srcObject = null;
    output?.getTracks().forEach(track => track.stop());
    stream.getTracks().forEach(track => track.stop());
    canvas.width = canvas.height = 0;
  };
  try {
    await video.play();
    canvas.width = video.videoWidth || 1280;
    canvas.height = video.videoHeight || 720;
    const draw = () => {
      context.filter = strength() > 0 ? "blur(" + strength() + "px)" : "none";
      context.drawImage(video, 0, 0, canvas.width, canvas.height);
    };
    draw();
    output = canvas.captureStream(15);
    const paint = () => {
      draw();
      timer = setTimeout(paint, 1000 / 15);
    };
    timer = setTimeout(paint, 1000 / 15);
    return { track: output.getVideoTracks()[0], stop };
  } catch (error) {
    stop();
    throw error;
  }
}
