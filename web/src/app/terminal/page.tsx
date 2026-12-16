import Terminal from "../components/terminal/Terminal";
export default function Page() {
  return (
    <div
      style={{
        minHeight: "100vh",
        background: "#070e16",
        padding: "clamp(4px,1vw,20px)",
      }}
    >
      <Terminal />
    </div>
  );
}
