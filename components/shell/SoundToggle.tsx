"use client";

import { Volume2, VolumeX } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { isSoundEnabled, setSoundEnabled, sound } from "@/lib/audio/sound";

export function SoundToggle() {
  const [enabled, setEnabled] = useState(true);

  useEffect(() => {
    setEnabled(isSoundEnabled());
    const handler = (event: Event) => {
      const custom = event as CustomEvent<{ enabled: boolean }>;
      if (custom.detail) setEnabled(custom.detail.enabled);
    };
    window.addEventListener("verdict-sound-toggle", handler);
    return () => window.removeEventListener("verdict-sound-toggle", handler);
  }, []);

  const toggle = () => {
    const next = !enabled;
    setEnabled(next);
    setSoundEnabled(next);
    if (next) sound.click();
  };

  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-sm"
      onClick={toggle}
      aria-label={enabled ? "Mute audio cues" : "Unmute audio cues"}
      title={enabled ? "Audio cues active" : "Audio cues muted"}
      className="text-muted-foreground hover:text-foreground"
    >
      {enabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4 text-muted-foreground" />}
    </Button>
  );
}
