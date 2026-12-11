import {
  AbsoluteFill,
  Interactive,
  Sequence,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
  interpolate,
} from "remotion";
import { Audio, Video } from "@remotion/media";
import captions from "../captions.json";

function Brand({ large = false }: { large?: boolean }) {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: large ? 25 : 14,
        fontFamily: "Arial, sans-serif",
        fontWeight: 700,
        fontSize: large ? 100 : 38,
        letterSpacing: large ? -5 : -1.5,
      }}
    >
      <span
        style={{
          display: "grid",
          placeItems: "center",
          width: large ? 106 : 49,
          height: large ? 106 : 49,
          borderRadius: large ? 27 : 14,
          background: "#176a56",
          color: "#f0f3df",
        }}
      >
        <svg
          width={large ? 72 : 32}
          height={large ? 72 : 32}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
        >
          <path d="M3 5.5c3-1 6-.6 9 1.5 3-2.1 6-2.5 9-1.5v13c-3-1-6-.6-9 1.5-3-2.1-6-2.5-9-1.5zM12 7v13" />
        </svg>
      </span>
      <span>
        ReadSlot<span style={{ color: "#579b79" }}>.</span>
      </span>
    </div>
  );
}
function CaptionTrack() {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const caption = captions.find(
    (entry) =>
      (frame / fps) * 1000 >= entry.startMs &&
      (frame / fps) * 1000 < entry.endMs,
  );
  if (!caption) return null;
  return (
    <div
      style={{
        position: "absolute",
        bottom: 30,
        left: 140,
        right: 140,
        textAlign: "center",
        zIndex: 50,
      }}
    >
      <span
        style={{
          display: "inline-block",
          background: "#203b35ed",
          color: "#fffef5",
          padding: "12px 25px",
          fontFamily: "Arial, sans-serif",
          fontSize: 28,
          borderRadius: 10,
          lineHeight: 1.35,
          maxWidth: 1500,
        }}
      >
        {caption.text}
      </span>
    </div>
  );
}
function Intro() {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return (
    <AbsoluteFill
      style={{ background: "#f3f3e8", color: "#203b35", padding: "70px 100px" }}
    >
      <Brand />
      <Interactive.Div
        name="Backlog headline"
        style={{
          position: "absolute",
          left: 100,
          top: 320,
          whiteSpace: "pre-line",
          fontFamily: "Georgia, serif",
          fontSize: 126,
          lineHeight: 1.06,
          letterSpacing: -5,
          translate: interpolate(frame, [0, fps], ["0px 30px", "0px 0px"], {
            extrapolateRight: "clamp",
          }),
        }}
      >
        Saved for later.
        <br />
        <span style={{ color: "#83967b" }}>Still unread.</span>
      </Interactive.Div>
      {[
        "A thought worth keeping",
        "An article for tomorrow",
        "The next useful idea",
      ].map((title, index) => (
        <div
          key={title}
          style={{
            position: "absolute",
            width: 520,
            height: 220,
            top: 230 + index * 138,
            right: 150 - index * 16,
            background: index === 2 ? "#1a5444" : "#fffef6",
            color: index === 2 ? "#f0f3df" : "#5e7861",
            boxShadow: "0 20px 70px #29482b10",
            border: "1px solid #dfe5d6",
            borderRadius: 24,
            padding: 38,
            rotate: `${-8 + index * 5}deg`,
            fontSize: 28,
            fontFamily: "Georgia, serif",
          }}
        >
          <div
            style={{
              fontFamily: "Arial",
              fontSize: 12,
              letterSpacing: 2,
              marginBottom: 26,
              opacity: 0.6,
            }}
          >
            SAVED PAGE / {index + 1}
          </div>
          {title}
        </div>
      ))}
      <div
        style={{
          position: "absolute",
          left: 100,
          bottom: 140,
          fontSize: 16,
          letterSpacing: 2,
          color: "#8c9980",
          fontFamily: "Arial",
        }}
      >
        ILLUSTRATIVE INTRO
      </div>
    </AbsoluteFill>
  );
}
function Reveal() {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return (
    <AbsoluteFill
      style={{
        background: "#e8edde",
        color: "#234c38",
        justifyContent: "center",
        alignItems: "center",
      }}
    >
      <Interactive.Div
        name="Brand reveal"
        style={{
          opacity: interpolate(frame, [0, 0.5 * fps], [0, 1], {
            extrapolateRight: "clamp",
          }),
          translate: interpolate(
            frame,
            [0, 0.7 * fps],
            ["0px 25px", "0px 0px"],
            { extrapolateRight: "clamp" },
          ),
        }}
      >
        <Brand large />
      </Interactive.Div>
      <Interactive.Div
        name="Tagline"
        style={{
          fontFamily: "Georgia, serif",
          fontSize: 47,
          marginTop: 35,
          color: "#71876a",
        }}
      >
        Make time for what matters.
      </Interactive.Div>
      <div
        style={{
          position: "absolute",
          bottom: 170,
          font: "16px Arial",
          letterSpacing: 3,
          color: "#809475",
        }}
      >
        A LOCAL READING COMPANION FOR CHROME
      </div>
    </AbsoluteFill>
  );
}
function ProductScene({
  label,
  title,
  caption,
  file,
  sample = false,
}: {
  label: string;
  title: string;
  caption: string;
  file: string;
  sample?: boolean;
}) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return (
    <AbsoluteFill style={{ background: "#f5f5ec", color: "#203b35" }}>
      <div style={{ position: "absolute", left: 100, top: 65 }}>
        <Brand />
      </div>
      <Interactive.Div
        name="Scene headline"
        style={{
          position: "absolute",
          top: 306,
          left: 100,
          width: 950,
          translate: interpolate(
            frame,
            [0, 0.6 * fps],
            ["0px 20px", "0px 0px"],
            { extrapolateRight: "clamp" },
          ),
          opacity: interpolate(frame, [0, 0.4 * fps], [0, 1], {
            extrapolateRight: "clamp",
          }),
        }}
      >
        <div
          style={{
            font: "700 17px Arial",
            color: "#799374",
            letterSpacing: 3,
            marginBottom: 26,
          }}
        >
          {label}
        </div>
        <div
          style={{
            font: "90px/1.1 Georgia, serif",
            letterSpacing: -3.2,
            whiteSpace: "pre-line",
          }}
        >
          {title}
        </div>
        <div
          style={{
            marginTop: 35,
            font: "25px/1.65 Arial",
            color: "#87947b",
            maxWidth: 760,
          }}
        >
          {caption}
        </div>
        <div
          style={{
            marginTop: 37,
            display: "inline-block",
            padding: "9px 16px",
            background: "#e9eedf",
            borderRadius: 30,
            font: "14px Arial",
            color: "#728768",
          }}
        >
          LOCAL DATA · YOUR NOTES · YOUR PACE
        </div>
      </Interactive.Div>
      <div
        style={{
          position: "absolute",
          top: 80,
          right: 100,
          width: 654,
          height: 887,
          borderRadius: 22,
          overflow: "hidden",
          boxShadow: "0 25px 85px #29482b20",
          border: "1px solid #d8e0cd",
          background: "#f8f8f3",
        }}
      >
        <div
          style={{
            height: 45,
            display: "flex",
            alignItems: "center",
            padding: "0 20px",
            background: "#e9ede3",
            font: "12px Arial",
            color: "#849078",
            gap: 7,
          }}
        >
          <span
            style={{
              height: 7,
              width: 7,
              background: "#c4ceba",
              borderRadius: 10,
            }}
          />
          <span
            style={{
              height: 7,
              width: 7,
              background: "#c4ceba",
              borderRadius: 10,
            }}
          />
          <span style={{ marginLeft: 12 }}>
            ReadSlot / real extension capture
          </span>
        </div>
        <Video
          src={staticFile(file)}
          trimBefore={fps}
          muted
          style={{ width: 654, height: 841 }}
          objectFit="fill"
        />
      </div>
      {sample && (
        <div
          style={{
            position: "absolute",
            right: 112,
            bottom: 118,
            color: "#465e3e",
            background: "#eff3e5ed",
            padding: "9px 15px",
            borderRadius: 8,
            font: "15px Arial",
          }}
        >
          Illustrative draft · review actions are real
        </div>
      )}
    </AbsoluteFill>
  );
}
function Closing() {
  return (
    <AbsoluteFill
      style={{
        background: "#173f33",
        color: "#eff3df",
        justifyContent: "center",
        alignItems: "center",
      }}
    >
      <div
        style={{
          font: "16px Arial",
          letterSpacing: 4,
          color: "#abc39a",
          marginBottom: 35,
        }}
      >
        READSLOT
      </div>
      <Interactive.Div
        name="Closing message"
        style={{
          font: "110px/1.12 Georgia, serif",
          textAlign: "center",
          letterSpacing: -3,
        }}
      >
        Make time for
        <br />
        <span style={{ color: "#cbdcae" }}>what matters.</span>
      </Interactive.Div>
      <div
        style={{
          font: "19px Arial",
          letterSpacing: 2,
          color: "#8fad91",
          marginTop: 42,
        }}
      >
        ONE USEFUL READ AT A TIME.
      </div>
    </AbsoluteFill>
  );
}

/** Authored scene boundaries stay editable; media and narration are entirely local. */
export function ReadSlotDemo() {
  const { fps } = useVideoConfig();
  return (
    <AbsoluteFill style={{ background: "#f3f3e8" }}>
      <Sequence name="The backlog" durationInFrames={6 * fps}>
        <Intro />
        <Audio src={staticFile("narration-0.wav")} />
      </Sequence>
      <Sequence
        name="ReadSlot reveal"
        from={6 * fps}
        durationInFrames={5 * fps}
      >
        <Reveal />
        <Audio src={staticFile("narration-1.wav")} />
      </Sequence>
      <Sequence
        name="Save a real page"
        from={11 * fps}
        durationInFrames={10 * fps}
      >
        <ProductScene
          label="01 / SAVE WITH INTENT"
          title={"Give a page\na moment."}
          caption="A topic. A deadline. A little room to read."
          file="capture-save.webm"
        />
        <Audio src={staticFile("narration-2.wav")} />
      </Sequence>
      <Sequence
        name="Choose what fits"
        from={21 * fps}
        durationInFrames={10 * fps}
      >
        <ProductScene
          label="02 / CHOOSE WHAT FITS"
          title={"Ten minutes?\nOne clear next read."}
          caption="A deadline-led suggestion that respects your available time."
          file="capture-now.webm"
        />
        <Audio src={staticFile("narration-3.wav")} />
      </Sequence>
      <Sequence
        name="Keep and review"
        from={31 * fps}
        durationInFrames={12 * fps}
      >
        <ProductScene
          label="03 / READ, NOTE, REVIEW"
          title={"Keep the insight.\nYou approve it."}
          caption="Notes first. Optional Groq. Every review decision stays local."
          file="capture-review.webm"
          sample
        />
        <Audio src={staticFile("narration-4.wav")} />
      </Sequence>
      <Sequence
        name="Close the loop"
        from={43 * fps}
        durationInFrames={11 * fps}
      >
        <ProductScene
          label="04 / CLOSE THE LOOP"
          title={"A useful thought.\nA real next step."}
          caption="Re-read, act, or check in later. Keep the next step beside the source."
          file="capture-followup.webm"
        />
        <Audio src={staticFile("narration-5.wav")} />
      </Sequence>
      <Sequence name="Make time" from={54 * fps} durationInFrames={6 * fps}>
        <Closing />
        <Audio src={staticFile("narration-6.wav")} />
      </Sequence>
      <CaptionTrack />
    </AbsoluteFill>
  );
}
