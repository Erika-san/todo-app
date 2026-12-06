// どの画面にも当たらない URL(例: /abc)。[lang] の中の not-found.tsx を出す
import { notFound } from "next/navigation";

export default function CatchAll() {
  notFound();
}
