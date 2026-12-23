export function Notes({ notes }: { notes: string[] }) {
  return (
    <ul className="trips-notes">
      {notes.map((note) => <li key={note}>{note}</li>)}
    </ul>
  )
}
