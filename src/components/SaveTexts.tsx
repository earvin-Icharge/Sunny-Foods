"use client";
import { useEffect } from "react";
import { useTranslations } from "next-intl";
import { setNoAnswerText } from "@/lib/send";

/** Gives send() (src/lib/send.ts) the words for "no answer arrived" in the person's language. Shows nothing. */
export function SaveTexts() {
  const text = useTranslations("common")("offline");
  useEffect(() => setNoAnswerText(text), [text]);
  return null;
}
