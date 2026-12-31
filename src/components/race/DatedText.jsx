/** 出典の字の年月（日）は途中で折り返さない */
export default function DatedText({ text }) {
  return text.split(/(\d{4}年\d{1,2}月(?:\d{1,2}日)?)/).map((part, i) =>
    i % 2 === 1 ? (
      <span key={i} className="oam-nw">
        {part}
      </span>
    ) : (
      part
    ),
  );
}
