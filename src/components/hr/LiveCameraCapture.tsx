import { useEffect, useRef, useState } from "react";
import { Camera, RefreshCw, AlertCircle, Check, SwitchCamera } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { dataUrlToFile } from "@/lib/utils";

interface LiveCameraCaptureProps {
  onCapture: (base64Image: string) => void;
  onCancel?: () => void;
  className?: string;
  initialCaptured?: string | null;
  autoStart?: boolean;
  defaultFacingMode?: "user" | "environment";
  overlayMode?: "face" | "none";
  captureLabel?: string;
  capturedLabel?: string;
}

export function LiveCameraCapture({
  onCapture,
  onCancel,
  className = "",
  initialCaptured = null,
  autoStart = true,
  defaultFacingMode = "user",
  overlayMode = "face",
  captureLabel = "Capture Selfie",
  capturedLabel = "Selfie Captured",
}: LiveCameraCaptureProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [capturedImage, setCapturedImage] = useState<string | null>(initialCaptured);
  const [cameraEnabled, setCameraEnabled] = useState(Boolean(autoStart));
  const [isStarting, setIsStarting] = useState(Boolean(autoStart));
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [facingMode, setFacingMode] = useState<"user" | "environment">(defaultFacingMode);

  const stopStream = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
  };

  const startCamera = async (mode: "user" | "environment" = facingMode) => {
    setIsStarting(true);
    setCameraError(null);
    stopStream();

    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setCameraError("Camera access is not supported by this browser. Please use an updated modern browser (Chrome, Firefox, Safari, Edge).");
      setIsStarting(false);
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: mode,
          width: { ideal: 640 },
          height: { ideal: 480 },
        },
        audio: false,
      });

      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }
      setIsStarting(false);
    } catch (err: any) {
      console.error("Camera access error:", err);
      if (err.name === "NotAllowedError" || err.name === "PermissionDeniedError") {
        setCameraError("Camera permission was denied. Please allow camera access in your browser settings to punch attendance.");
      } else if (err.name === "NotFoundError" || err.name === "DevicesNotFoundError") {
        setCameraError("No camera hardware found on this device. A camera is required for identity verification.");
      } else if (err.name === "NotReadableError" || err.name === "TrackStartError") {
        setCameraError("Camera is currently in use by another application. Please close other camera apps and retry.");
      } else {
        setCameraError(err.message || "Failed to initialize camera. Please check device permissions.");
      }
      setIsStarting(false);
    }
  };

  useEffect(() => {
    if (cameraEnabled && !capturedImage) {
      startCamera(facingMode);
    } else {
      stopStream();
    }
    return () => {
      stopStream();
    };
  }, [facingMode, capturedImage, cameraEnabled]);

  const handleCapture = () => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0 || video.videoHeight === 0) return;

    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    // If front camera, mirror image to match user preview
    if (facingMode === "user") {
      ctx.translate(canvas.width, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    // Convert to high-quality JPEG data URL
    const dataUrl = canvas.toDataURL("image/jpeg", 0.85);
    setCapturedImage(dataUrl);
    stopStream();
    onCapture(dataUrl);
  };

  const handleRetake = () => {
    setCapturedImage(null);
    setCameraEnabled(true);
    startCamera(facingMode);
  };

  const toggleFacingMode = () => {
    const next = facingMode === "user" ? "environment" : "user";
    setFacingMode(next);
  };

  if (!cameraEnabled && !capturedImage) {
    return (
      <div className={`flex flex-col items-center justify-center rounded-lg border border-dashed border-border bg-muted/20 p-4 text-center ${className}`}>
        <p className="text-xs text-muted-foreground mb-2.5">
          Selfie is optional inside office geofence. Open camera only if needed.
        </p>
        <Button type="button" variant="outline" size="sm" onClick={() => setCameraEnabled(true)}>
          <Camera className="mr-2 size-4" /> Open Camera (Optional Selfie)
        </Button>
      </div>
    );
  }

  return (
    <div className={`flex flex-col space-y-3 ${className}`}>
      <div className="relative aspect-[4/3] w-full overflow-hidden rounded-lg border border-border bg-black/90 shadow-inner">
        {cameraError ? (
          <div className="flex h-full flex-col items-center justify-center p-6 text-center">
            <Alert variant="destructive" className="border-destructive/40 bg-destructive/10 text-left">
              <AlertCircle className="size-4" />
              <AlertTitle>Camera Required</AlertTitle>
              <AlertDescription className="text-xs leading-relaxed mt-1">
                {cameraError}
              </AlertDescription>
            </Alert>
            <Button
              variant="outline"
              size="sm"
              className="mt-4"
              onClick={() => startCamera(facingMode)}
            >
              <RefreshCw className="mr-2 size-3.5" /> Try Again
            </Button>
          </div>
        ) : capturedImage ? (
          <div className="relative h-full w-full">
            <img
              src={capturedImage}
              alt="Live Captured Selfie"
              className="h-full w-full object-cover"
            />
            <div className="absolute top-2 left-2 flex items-center gap-1.5 rounded bg-emerald-600/90 px-2 py-0.5 text-[11px] font-semibold text-white shadow">
              <Check className="size-3" /> {capturedLabel}
            </div>
          </div>
        ) : (
          <div className="relative h-full w-full">
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className={`h-full w-full object-cover ${facingMode === "user" ? "-scale-x-100" : ""}`}
            />
            {isStarting && (
              <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/70 text-white">
                <RefreshCw className="size-6 animate-spin text-accent" />
                <p className="mt-2 text-xs font-medium">Starting camera…</p>
              </div>
            )}
            {!isStarting && (
              <>
                <div className="absolute top-2 left-2 flex items-center gap-1.5 rounded bg-red-600/90 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-white shadow">
                  <span className="size-1.5 animate-pulse rounded-full bg-white" /> Live Camera
                </div>
                <button
                  type="button"
                  onClick={toggleFacingMode}
                  title="Switch camera"
                  className="absolute top-2 right-2 rounded-full bg-black/50 p-1.5 text-white backdrop-blur hover:bg-black/70"
                >
                  <SwitchCamera className="size-4" />
                </button>
                {/* Face Alignment Oval Overlay */}
                {overlayMode === "face" ? (
                  <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                    <div className="h-44 w-36 rounded-[50%] border-2 border-dashed border-white/40 shadow-sm" />
                  </div>
                ) : null}
              </>
            )}
          </div>
        )}
      </div>

      <div className="flex items-center gap-2">
        {capturedImage ? (
          <Button
            type="button"
            variant="outline"
            className="flex-1"
            onClick={handleRetake}
          >
            <RefreshCw className="mr-2 size-4" /> Retake Photo
          </Button>
        ) : (
          <Button
            type="button"
            className="flex-1 bg-primary text-primary-foreground hover:bg-primary/90"
            disabled={isStarting || Boolean(cameraError)}
            onClick={handleCapture}
          >
            <Camera className="mr-2 size-4" /> {captureLabel}
          </Button>
        )}
        {!autoStart && !capturedImage && (
          <Button
            type="button"
            variant="ghost"
            onClick={() => {
              stopStream();
              setCameraEnabled(false);
            }}
          >
            Close Camera
          </Button>
        )}
        {onCancel && (
          <Button type="button" variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
        )}
      </div>
    </div>
  );
}

export function TakePhotoButton({
  onCaptureFile,
  filenamePrefix = "photo",
  label = "Take photo",
  title = "Take photo with camera",
  description = "Point camera at the sample, artwork, bill, or document and capture.",
  variant = "outline",
  size = "sm",
  disabled = false,
  className,
}: {
  onCaptureFile: (file: File, base64Url: string) => void | Promise<void>;
  filenamePrefix?: string;
  label?: string;
  title?: string;
  description?: string;
  variant?: "default" | "outline" | "secondary" | "ghost";
  size?: "default" | "sm" | "lg" | "icon";
  disabled?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button
        type="button"
        size={size}
        variant={variant}
        disabled={disabled}
        className={className}
        onClick={() => setOpen(true)}
      >
        <Camera className="size-4 mr-1.5" /> {label}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>{description}</DialogDescription>
          </DialogHeader>
          {open ? (
            <LiveCameraCapture
              autoStart
              defaultFacingMode="environment"
              overlayMode="none"
              captureLabel="Capture Photo"
              capturedLabel="Photo Captured"
              onCapture={async (b64) => {
                const file = dataUrlToFile(b64, `${filenamePrefix}_${Date.now()}.jpg`);
                setOpen(false);
                await onCaptureFile(file, b64);
              }}
              onCancel={() => setOpen(false)}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}
