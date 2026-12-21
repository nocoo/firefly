"use client";

import { useRef, useState } from "react";
import { Button } from "@nocoo/basalt/components/button";
import { Slider } from "@nocoo/basalt/components/slider";
import { Pause, Play } from "@nocoo/basalt/icons";
import type { HisFmPublishedCard } from "@/lib/hisfm/card-schema";
import {
  buildPodcastPlayerViewModel,
  clampProgress,
  formatPlaybackTime,
  nextPlaybackSpeed,
  type PlaybackSpeed,
  type PodcastAudioViewModel,
} from "@/models/podcast-player-vm";

export function PodcastPlayer({ card }: { card: HisFmPublishedCard }) {
  const model = buildPodcastPlayerViewModel(card);
  return (
    <div className="podcast-player" role="group" aria-label={`播客：${model.title}`}>
      {model.audio ? <PlaybackControls key={model.audio.audioUrl} audio={model.audio} /> : null}
      <a
        className="podcast-brand"
        href={model.episodePageUrl}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`在 his.fm 收听：${model.title}`}
      >
        <svg
          className="podcast-brand-wordmark"
          viewBox="0 0 600 170"
          aria-hidden="true"
          focusable="false"
        >
          <g
            fill="none"
            stroke="currentColor"
            strokeWidth="14"
            strokeLinecap="round"
            strokeLinejoin="round"
            transform="translate(20 16) scale(1.68 1.48)"
          >
            <path d="M10 8V83M10 54C10 28 61 27 61 55V83M85 44V83M143 42C129 31 108 38 109 50C110 62 146 56 146 72C146 86 123 88 111 78M197 83V31C197 13 209 10 223 12M184 43H224M248 83V42M248 59C248 32 287 33 287 60V83M287 60C287 33 327 33 327 60V83" />
            <circle fill="currentColor" stroke="none" cx="85" cy="15" r="7.5" />
            <circle fill="currentColor" stroke="none" cx="170" cy="80" r="7.5" />
          </g>
        </svg>
        <svg
          className="podcast-brand-symbol"
          viewBox="0 0 128 128"
          aria-hidden="true"
          focusable="false"
        >
          <g fill="none" stroke="currentColor" strokeWidth="17" strokeLinecap="round">
            <path d="M48 16C7 27 7 101 48 112M80 16C121 27 121 101 80 112" />
          </g>
        </svg>
        <span className="sr-only">{`在 his.fm 收听：${model.title}`}</span>
      </a>
    </div>
  );
}

function PlaybackControls({ audio }: { audio: PodcastAudioViewModel }) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [current, setCurrent] = useState(0);
  const [duration, setDuration] = useState(audio.durationSeconds);
  const [speed, setSpeed] = useState<PlaybackSpeed>(1);
  const [failed, setFailed] = useState(false);
  const maxDuration = duration > 0 ? duration : Math.max(current, 1);

  async function togglePlay() {
    const el = audioRef.current;
    if (!el) return;
    setFailed(false);
    if (!el.paused) return el.pause();
    try {
      await el.play();
    } catch {
      setFailed(true);
      setPlaying(false);
    }
  }

  return (
    <>
      {/* eslint-disable-next-line jsx-a11y/media-has-caption -- captions not in card API v1 */}
      <audio
        ref={audioRef}
        preload="none"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
        onError={() => {
          setFailed(true);
          setPlaying(false);
        }}
        onTimeUpdate={(e) => setCurrent(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => {
          const v = e.currentTarget.duration;
          if (Number.isFinite(v) && v > 0) setDuration(v);
        }}
      >
        <source src={audio.audioUrl} type={audio.mime} />
      </audio>
      <Button
        variant="ghost"
        size="icon"
        className="podcast-play"
        onClick={() => void togglePlay()}
        aria-label={playing ? "暂停" : "播放"}
      >
        {playing ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}
      </Button>
      <Slider
        className="podcast-progress"
        min={0}
        max={maxDuration}
        step={0.1}
        value={[clampProgress(current, maxDuration)]}
        onValueChange={([v]) => {
          const next = clampProgress(v ?? 0, maxDuration);
          if (audioRef.current) audioRef.current.currentTime = next;
          setCurrent(next);
        }}
        aria-label="播放进度"
      />
      <span className="podcast-time">
        {formatPlaybackTime(current)} /{" "}
        {duration > 0 ? formatPlaybackTime(duration) : audio.durationLabel}
      </span>
      <Button
        variant="ghost"
        size="sm"
        className="podcast-speed"
        onClick={() => {
          const next = nextPlaybackSpeed(speed);
          if (audioRef.current) audioRef.current.playbackRate = next;
          setSpeed(next);
        }}
        aria-label={`播放速度 ${speed} 倍，点击切换`}
      >
        {speed}x
      </Button>
      <span className="sr-only" role="status">
        {failed ? "音频暂时无法播放，请重试或在 his.fm 收听。" : ""}
      </span>
    </>
  );
}
