export function DestinationBlind({ text, time }: { text: string; time?: string }) {
  return (
    <div className="blind">
      <p className="blind-text" title={text}>
        {text}
      </p>
      {time ? <p className="blind-time">{time}</p> : null}
    </div>
  )
}
