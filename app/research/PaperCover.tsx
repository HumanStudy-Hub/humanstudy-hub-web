import Image from "next/image";

const covers = {
  "humanstudy-program": ["program-cover", "Three granular currents meet in sequence."],
  "humanstudy-bench": ["bench-cover", "Two distinct dust lanes cross in a shared field."],
} as const;

export default function PaperCover({slug}: {slug: keyof typeof covers}) {
  const [name,alt] = covers[slug];
  return <Image src={`/exhibit/starfields/${name}.webp`} alt={alt} width={1050} height={700}
    sizes="(max-width: 900px) 100vw, 570px" className="h-auto w-full" />;
}
