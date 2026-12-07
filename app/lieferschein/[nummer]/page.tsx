"use client";
import Image from "next/image";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { pdfErstellen, pdfBereitstellen, type PdfLieferschein } from "../../lib/lieferscheinPdf";
import ZugriffsSchutz from "../../components/ZugriffsSchutz";
import { useBenutzer } from "../../context/BenutzerContext";
import LieferscheinStatistik from "../../components/LieferscheinStatistik";
import { supabase } from "../../lib/supabase";
import type {
  ArtikelPosition,
  FertigerLieferschein,
} from "../../types/lieferschein";
type DatenbankPosition = {
  id: number;
  artikel: string;
  menge: number;
  einzelpreis: number | string | null;
};
type DatenbankSammelschein = {
  id: number;
  nummer: string;
  preis: number | string;
  annahmestelle_bestaetigt: boolean;
  annahmestelle_bestaetigt_am: string | null;
  sammelschein_positionen:
    | DatenbankPosition[]
    | null;
};
type SammelscheinBestaetigung = {
  bestaetigt: boolean;
  bestaetigtAm: string | null;
};
type DatenbankAnnahmestelle = {
  name: string;
};
type DatenbankLieferschein = {
  id: number;
  annahmestelle_id: number | null;
  nummer: string;
  status: string;
  erstellt_am: string;
  fertiggestellt_am: string | null;
  gesamtbetrag: number | string;
  gesamtteile: number;
  einmalige_firma: string | null;
  einmaliger_ansprechpartner: string | null;
  einmalige_strasse: string | null;
  einmalige_plz: string | null;
  einmaliger_ort: string | null;
  einmalige_telefon: string | null;
  einmalige_email: string | null;
  annahmestellen:
    | DatenbankAnnahmestelle
    | DatenbankAnnahmestelle[]
    | null;
  sammelscheine:
    | DatenbankSammelschein[]
    | null;
};
type LieferscheinFoto = {
  id: number;
  sammelscheinPositionId: number;
  dateipfad: string;
  dateiname: string;
  dateityp: string | null;
  dateigroesse: number | null;
  erstelltAm: string;
  signierteUrl: string;
};
const artikelMehrzahl: Record<string, string> = {
  Hemd: "Hemden",
  Hose: "Hosen",
  Jacke: "Jacken",
  Anzug: "Anzüge",
  Mantel: "Mäntel",
  Kleid: "Kleider",
};
function zahlUmwandeln(
  wert: number | string | null | undefined,
) {
  const zahl =
    typeof wert === "number"
      ? wert
      : Number(String(wert ?? "0").replace(",", "."));
  return Number.isFinite(zahl) ? zahl : 0;
}
function annahmestellenNameErmitteln(
  annahmestellen:
    | DatenbankAnnahmestelle
    | DatenbankAnnahmestelle[]
    | null,
) {
  if (Array.isArray(annahmestellen)) {
  return (
      annahmestellen[0]?.name ??
      "Unbekannte Annahmestelle"
    );
  }
  return (
    annahmestellen?.name ??
    "Unbekannte Annahmestelle"
  );
}
function lieferscheinUmwandeln(
  daten: DatenbankLieferschein,
): FertigerLieferschein {
  return {
    id: daten.id,
    nummer: daten.nummer,
    status: "Fertig",
    fertiggestelltAm:
      daten.fertiggestellt_am ?? daten.erstellt_am,
    annahmestelle: annahmestellenNameErmitteln(
      daten.annahmestellen,
    ),
    sammelscheine: (daten.sammelscheine ?? []).map(
      (sammelschein) => ({
        id: sammelschein.id,
        nummer: sammelschein.nummer,
        preis: zahlUmwandeln(sammelschein.preis),
        positionen: (
          sammelschein.sammelschein_positionen ?? []
        ).map((position) => ({
          id: position.id,
          artikel: position.artikel,
          menge: position.menge,
        })),
      }),
    ),
  };
}
export default function LieferscheinDetailPage() {
  const {
    aktuellerBenutzer,
  } = useBenutzer();
  const params = useParams<{ nummer: string }>();
  const [lieferschein, setLieferschein] =
    useState<FertigerLieferschein | null>(null);
  const [pdfDaten, setPdfDaten] = useState<PdfLieferschein | null>(null);
  const [druckFehler, setDruckFehler] = useState(false);
  const [datenGeladen, setDatenGeladen] =
    useState(false);
  const [fehler, setFehler] = useState("");
  const [fotos, setFotos] =
    useState<LieferscheinFoto[]>([]);
  const [
    fotoWirdGeloescht,
    setFotoWirdGeloescht,
  ] = useState<number | null>(null);
  const [fotoFehler, setFotoFehler] =
    useState("");
  const [
    sammelscheinBestaetigungen,
    setSammelscheinBestaetigungen,
  ] = useState<Record<number, SammelscheinBestaetigung>>({});
  const [
    bestaetigungWirdGespeichert,
    setBestaetigungWirdGespeichert,
  ] = useState<number | null>(null);
  const [
    bestaetigungsFehler,
    setBestaetigungsFehler,
  ] = useState("");
  useEffect(() => {
    let istAktiv = true;
    async function lieferscheinLaden() {
      setDatenGeladen(false);
      setPdfDaten(null);
      setDruckFehler(false);
      setFehler("");
      try {
        const gesuchteNummer = decodeURIComponent(
          params.nummer,
        );
        const { data, error } = await supabase
          .from("lieferscheine")
          .select(`
            id,
            annahmestelle_id,
            nummer,
            status,
            gesamtbetrag,
            gesamtteile,
            erstellt_am,
            fertiggestellt_am,
            einmalige_firma,
            einmaliger_ansprechpartner,
            einmalige_strasse,
            einmalige_plz,
            einmaliger_ort,
            einmalige_telefon,
            einmalige_email,
            annahmestellen (
              name
            ),
            sammelscheine (
              id,
              nummer,
              preis,
              annahmestelle_bestaetigt,
              annahmestelle_bestaetigt_am,
              sammelschein_positionen (
                id,
                artikel,
                menge,
                einzelpreis
              )
            )
          `)
          .eq("nummer", gesuchteNummer)
          .single();
        if (!istAktiv) {
          return;
        }
        if (error) {
          console.error(
            "Der Lieferschein konnte nicht geladen werden:",
            error,
          );
          setFehler(error.message);
          setLieferschein(null);
          return;
        }
        if (!data) {
          setLieferschein(null);
          return;
        }
        const datenbankLieferschein =
          data as DatenbankLieferschein;
        if (
          aktuellerBenutzer?.rolle ===
          "annahmestelle"
        ) {
          const annahmestellenId =
            aktuellerBenutzer.annahmestelleId;
          const status =
            datenbankLieferschein.status
              .trim()
              .toLowerCase();
          const istAbgeschlossen =
            status === "fertig" ||
            status === "geliefert";
          const istEigeneAnnahmestelle =
            annahmestellenId !== null &&
            datenbankLieferschein.annahmestelle_id ===
              annahmestellenId;
          if (
            !istEigeneAnnahmestelle ||
            !istAbgeschlossen
          ) {
            setLieferschein(null);
            setFehler(
              "Dieser Lieferschein ist für die aktuelle Annahmestelle nicht freigegeben.",
            );
            return;
          }
        }
        const geladenerLieferschein =
          lieferscheinUmwandeln(
            datenbankLieferschein,
          );
        setLieferschein(geladenerLieferschein);
        setPdfDaten(datenbankLieferschein);
        setSammelscheinBestaetigungen(
          Object.fromEntries(
            (datenbankLieferschein.sammelscheine ?? []).map(
              (sammelschein) => [
                sammelschein.id,
                {
                  bestaetigt:
                    sammelschein.annahmestelle_bestaetigt,
                  bestaetigtAm:
                    sammelschein.annahmestelle_bestaetigt_am,
                },
              ],
            ),
          ),
        );
        const {
          data: fotoDaten,
          error: fotoAbfrageFehler,
        } = await supabase
          .from("lieferschein_fotos")
          .select(`
            id,
            sammelschein_position_id,
            dateipfad,
            dateiname,
            dateityp,
            dateigroesse,
            erstellt_am
          `)
          .eq(
            "lieferschein_id",
            datenbankLieferschein.id,
          )
          .order("erstellt_am", {
            ascending: true,
          });
        if (fotoAbfrageFehler) {
          console.error(
            "Die Lieferscheinfotos konnten nicht geladen werden:",
            fotoAbfrageFehler,
          );
          setFotoFehler(
            fotoAbfrageFehler.message,
          );
          setFotos([]);
          return;
        }
        const geladeneFotos =
          await Promise.all(
            (fotoDaten ?? []).map(
              async (foto) => {
                const {
                  data: signierteDaten,
                  error:
                    signaturFehler,
                } = await supabase.storage
                  .from(
                    "lieferschein-fotos",
                  )
                  .createSignedUrl(
                    String(
                      foto.dateipfad,
                    ),
                    60 * 60,
                  );
                if (signaturFehler) {
                  throw new Error(
                    signaturFehler.message,
                  );
                }
                return {
                  id: Number(foto.id),
                  sammelscheinPositionId:
                    Number(
                      foto.sammelschein_position_id,
                    ),
                  dateipfad: String(
                    foto.dateipfad,
                  ),
                  dateiname: String(
                    foto.dateiname,
                  ),
                  dateityp:
                    foto.dateityp === null
                      ? null
                      : String(
                          foto.dateityp,
                        ),
                  dateigroesse:
                    foto.dateigroesse ===
                    null
                      ? null
                      : Number(
                          foto.dateigroesse,
                        ),
                  erstelltAm: String(
                    foto.erstellt_am,
                  ),
                  signierteUrl:
                    signierteDaten.signedUrl,
                };
              },
            ),
          );
        setFotos(geladeneFotos);
        setFotoFehler("");
      } catch (unbekannterFehler) {
        console.error(
          "Der Lieferschein konnte nicht geladen werden:",
          unbekannterFehler,
        );
        if (!istAktiv) {
          return;
        }
        setFehler(
          unbekannterFehler instanceof Error
            ? unbekannterFehler.message
            : "Der Lieferschein konnte nicht geladen werden.",
        );
        setLieferschein(null);
      } finally {
        if (istAktiv) {
          setDatenGeladen(true);
        }
      }
    }
    void lieferscheinLaden();
    return () => {
      istAktiv = false;
    };
  }, [params.nummer, aktuellerBenutzer]);
  function artikelText(
    position: ArtikelPosition,
  ) {
    if (position.menge === 1) {
      return position.artikel;
    }
    return (
      artikelMehrzahl[position.artikel] ??
      position.artikel
    );
  }
  function geldFormatieren(betrag: number) {
    return new Intl.NumberFormat("de-DE", {
      style: "currency",
      currency: "EUR",
    }).format(betrag);
  }
  function datumFormatieren(datum: string) {
    const datumAlsObjekt = new Date(datum);
    if (Number.isNaN(datumAlsObjekt.getTime())) {
      return "Unbekanntes Datum";
    }
    return datumAlsObjekt.toLocaleString("de-DE", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  }
  function fotosFuerPosition(
    positionsId: number,
  ) {
    return fotos.filter(
      (foto) =>
        foto.sammelscheinPositionId ===
        positionsId,
    );
  }
  async function fotoLoeschen(
    foto: LieferscheinFoto,
  ) {
    if (
      aktuellerBenutzer?.rolle !==
      "admin"
    ) {
      return;
    }
    const bestaetigt =
      window.confirm(
        `Möchtest du das Foto „${foto.dateiname}“ wirklich löschen?`,
      );
    if (!bestaetigt) {
      return;
    }
    setFotoWirdGeloescht(foto.id);
    setFotoFehler("");
    try {
      const {
        error: speicherFehler,
      } = await supabase.storage
        .from("lieferschein-fotos")
        .remove([foto.dateipfad]);
      if (speicherFehler) {
        throw new Error(
          speicherFehler.message,
        );
      }
      const { error: datenbankFehler } =
        await supabase
          .from("lieferschein_fotos")
          .delete()
          .eq("id", foto.id);
      if (datenbankFehler) {
        throw new Error(
          datenbankFehler.message,
        );
      }
      setFotos(
        (aktuelleFotos) =>
          aktuelleFotos.filter(
            (eintrag) =>
              eintrag.id !== foto.id,
          ),
      );
    } catch (unbekannterFehler) {
      console.error(
        "Das Foto konnte nicht gelöscht werden:",
        unbekannterFehler,
      );
      setFotoFehler(
        unbekannterFehler instanceof
          Error
          ? unbekannterFehler.message
          : "Das Foto konnte nicht gelöscht werden.",
      );
    } finally {
      setFotoWirdGeloescht(null);
    }
  }
  async function sammelscheinBestaetigungUmschalten(
    sammelscheinId: number,
  ) {
    if (
      aktuellerBenutzer?.rolle !== "annahmestelle" &&
      aktuellerBenutzer?.rolle !== "admin"
    ) {
      return;
    }
    const bisher =
      sammelscheinBestaetigungen[sammelscheinId] ?? {
        bestaetigt: false,
        bestaetigtAm: null,
      };
    const neuerStatus = !bisher.bestaetigt;
    const bestaetigtAm =
      neuerStatus ? new Date().toISOString() : null;
    setBestaetigungWirdGespeichert(sammelscheinId);
    setBestaetigungsFehler("");
    const { error } = await supabase
      .from("sammelscheine")
      .update({
        annahmestelle_bestaetigt: neuerStatus,
        annahmestelle_bestaetigt_am: bestaetigtAm,
      })
      .eq("id", sammelscheinId);
    if (error) {
      setBestaetigungsFehler(
        `Der Haken konnte nicht gespeichert werden: ${error.message}`,
      );
      setBestaetigungWirdGespeichert(null);
      return;
    }
    setSammelscheinBestaetigungen((aktuell) => ({
      ...aktuell,
      [sammelscheinId]: {
        bestaetigt: neuerStatus,
        bestaetigtAm,
      },
    }));
    setBestaetigungWirdGespeichert(null);
  }
  function lieferscheinDrucken() {
    if (!pdfDaten || !lieferschein || !datenGeladen || fehler) return;
    setDruckFehler(false);

    const istAppleMobilgeraet =
      /iPad|iPhone|iPod/.test(navigator.userAgent) ||
      (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

    if (!istAppleMobilgeraet) {
      window.print();
      return;
    }

    try {
      pdfBereitstellen(pdfErstellen(pdfDaten), false);
    } catch {
      setDruckFehler(true);
    }
  }

  const gesamtTeile =
    lieferschein?.sammelscheine.reduce(
      (summe, sammelschein) => {
        const teileDesSammelscheins =
          sammelschein.positionen.reduce(
            (positionsSumme, position) =>
              positionsSumme + position.menge,
            0,
          );
        return summe + teileDesSammelscheins;
      },
      0,
    ) ?? 0;
  const gesamtBetrag =
    lieferschein?.sammelscheine.reduce(
      (summe, sammelschein) =>
        summe + sammelschein.preis,
      0,
    ) ?? 0;
  const darfLieferungKontrollieren =
    aktuellerBenutzer?.rolle === "annahmestelle" ||
    aktuellerBenutzer?.rolle === "admin";
  const anzahlBestaetigt =
    lieferschein?.sammelscheine.filter(
      (sammelschein) =>
        sammelscheinBestaetigungen[sammelschein.id]?.bestaetigt === true,
    ).length ?? 0;
  const anzahlSammelscheine =
    lieferschein?.sammelscheine.length ?? 0;
  const lieferungVollstaendigKontrolliert =
    anzahlSammelscheine > 0 &&
    anzahlBestaetigt === anzahlSammelscheine;
  return (
    <ZugriffsSchutz
      berechtigung="lieferscheine_anzeigen"
      titel="Lieferscheindetails gesperrt"
      beschreibung="Der aktuell ausgewählte Benutzer darf keine Lieferscheindetails anzeigen."
      zurueckLink="/lieferscheine"
      zurueckText="Zur Lieferscheinübersicht"
    >
      <main className="min-h-screen bg-gradient-to-b from-slate-50 via-white to-cyan-50/30 print:bg-white">
      <header className="relative overflow-hidden bg-slate-950 px-5 py-7 text-white print:hidden sm:px-6 sm:py-9">
        <div className="absolute -right-20 -top-24 h-64 w-64 rounded-full bg-cyan-400/15 blur-3xl" />
        <div className="absolute -bottom-24 left-1/4 h-56 w-56 rounded-full bg-blue-500/15 blur-3xl" />
        <div className="relative mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-5">
          <div className="flex items-center gap-4">
            <div className="rounded-2xl bg-white p-2 shadow-lg">
              <Image
                src="/washly-logo.png"
                alt="Washly Logo"
                width={72}
                height={72}
                priority
                className="h-14 w-14 rounded-xl object-contain sm:h-16 sm:w-16"
              />
            </div>
            <div>
              <p className="text-sm font-bold uppercase tracking-[0.2em] text-cyan-300">
                Washly
              </p>
              <h1 className="mt-1 text-2xl font-black tracking-tight sm:text-3xl">
                Lieferschein
              </h1>
              <p className="mt-1 text-sm text-slate-300">
                Übersicht, Kontrolle und Druckansicht
              </p>
            </div>
          </div>
          <Link
            href="/lieferscheine"
            className="rounded-xl bg-white px-5 py-3 text-sm font-bold text-slate-950 shadow-sm transition hover:bg-slate-100"
          >
            Zurück zu den Lieferscheinen
          </Link>
        </div>
      </header>
      <section className="mx-auto max-w-5xl px-6 py-10 print:max-w-none print:px-0 print:py-0">
        {!datenGeladen && (
          <div className="rounded-2xl bg-white p-6 shadow">
            <p className="text-slate-600">
              Lieferschein wird aus Supabase geladen ...
            </p>
          </div>
        )}
        {datenGeladen && fehler && (
          <div className="rounded-2xl bg-red-100 p-6 text-red-800 shadow">
            <h2 className="text-xl font-bold">
              Lieferschein konnte nicht geladen werden
            </h2>
            <p className="mt-2 text-sm">
              {fehler}
            </p>
            <div className="mt-5 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() =>
                  window.location.reload()
                }
                className="rounded-xl bg-red-800 px-5 py-3 font-bold text-white"
              >
                Erneut versuchen
              </button>
              <Link
                href="/lieferscheine"
                className="rounded-xl border border-red-300 bg-white px-5 py-3 font-bold text-red-800"
              >
                Zurück zur Liste
              </Link>
            </div>
          </div>
        )}
        {bestaetigungsFehler && (
          <div className="mb-6 rounded-2xl bg-red-100 p-5 text-red-800 shadow print:hidden">
            <p className="font-bold">
              Kontrolle konnte nicht gespeichert werden
            </p>
            <p className="mt-1 text-sm">
              {bestaetigungsFehler}
            </p>
          </div>
        )}
        {fotoFehler && (
          <div className="mb-6 rounded-2xl bg-yellow-100 p-5 text-yellow-900 shadow print:hidden">
            <p className="font-bold">
              Fotos konnten nicht vollständig geladen werden
            </p>
            <p className="mt-1 text-sm">
              {fotoFehler}
            </p>
          </div>
        )}
        {datenGeladen &&
          !fehler &&
          !lieferschein && (
            <div className="rounded-2xl bg-white p-8 text-center shadow">
              <h2 className="text-xl font-bold text-slate-900">
                Lieferschein nicht gefunden
              </h2>
              <p className="mt-2 text-slate-600">
                Unter dieser Nummer wurde in Supabase
                kein Lieferschein gefunden.
              </p>
              <Link
                href="/lieferscheine"
                className="mt-6 inline-block rounded-xl bg-slate-950 px-5 py-3 font-bold text-white"
              >
                Zurück zu den Lieferscheinen
              </Link>
            </div>
          )}
        {datenGeladen &&
          !fehler &&
          lieferschein && (
            <>
              <div className="mb-6 flex flex-wrap gap-3 print:hidden">
                <button
                  type="button"
                  onClick={lieferscheinDrucken}
                  className="rounded-xl bg-blue-600 px-5 py-3 font-bold text-white transition hover:bg-blue-700"
                >
                  🖨️ Lieferschein drucken
                </button>
                <Link
                  href={`/lieferschein/${encodeURIComponent(lieferschein.nummer)}/pdf`}
                  className="rounded-xl border border-blue-200 bg-blue-50 px-5 py-3 font-bold text-blue-800"
                >
                  PDF-Ansicht
                </Link>
                {druckFehler && (
                  <p role="status" className="w-full text-sm text-red-700">
                    Die PDF konnte nicht geöffnet werden. Versuche es über „PDF-Ansicht“.
                  </p>
                )}
                <Link
                  href="/lieferscheine"
                  className="rounded-xl border border-slate-300 bg-white px-5 py-3 font-bold text-slate-700"
                >
                  Zurück
                </Link>
              </div>
              <div className="rounded-2xl bg-white p-6 shadow print:rounded-none print:p-0 print:shadow-none">
                <div className="hidden border-b-2 border-slate-900 pb-5 print:flex print:items-center print:justify-between print:gap-6">
                  <div className="flex items-center gap-4">
                    <Image
                      src="/washly-logo.png"
                      alt="Washly Logo"
                      width={88}
                      height={88}
                      className="h-20 w-20 object-contain"
                    />
                    <div>
                      <p className="text-xs font-bold uppercase tracking-[0.22em] text-slate-500">
                        Washly
                      </p>
                      <h1 className="mt-1 text-3xl font-black text-slate-950">
                        Lieferschein
                      </h1>
                    </div>
                  </div>
                  <div className="text-right">
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                      Belegnummer
                    </p>
                    <p className="mt-1 text-xl font-black text-slate-950">
                      {lieferschein.nummer}
                    </p>
                  </div>
                </div>
                <div className="grid gap-4 print:mt-6 sm:grid-cols-3">
                  <div className="rounded-2xl border border-blue-100 bg-blue-50/70 p-4 print:rounded-none print:border-slate-300 print:bg-white">
                    <p className="text-xs font-bold uppercase tracking-wide text-blue-700 print:text-slate-500">
                      Lieferschein
                    </p>
                    <p className="mt-2 text-2xl font-black text-slate-950">
                      {lieferschein.nummer}
                    </p>
                  </div>
                  <div className="rounded-2xl border border-cyan-100 bg-cyan-50/70 p-4 print:rounded-none print:border-slate-300 print:bg-white">
                    <p className="text-xs font-bold uppercase tracking-wide text-cyan-700 print:text-slate-500">
                      Annahmestelle
                    </p>
                    <p className="mt-2 text-xl font-black text-slate-950">
                      {lieferschein.annahmestelle}
                    </p>
                  </div>
                  <div className="rounded-2xl border border-emerald-100 bg-emerald-50/70 p-4 print:rounded-none print:border-slate-300 print:bg-white">
                    <p className="text-xs font-bold uppercase tracking-wide text-emerald-700 print:text-slate-500">
                      Fertiggestellt
                    </p>
                    <p className="mt-2 text-sm font-bold text-slate-950">
                      {datumFormatieren(lieferschein.fertiggestelltAm)}
                    </p>
                    <span className="mt-3 inline-flex rounded-full bg-emerald-600 px-3 py-1 text-xs font-bold text-white print:border print:border-emerald-700 print:bg-white print:text-emerald-700">
                      {lieferschein.status}
                    </span>
                  </div>
                </div>
                {darfLieferungKontrollieren &&
                  lieferschein.sammelscheine.length > 0 && (
                  <div className="mt-8 rounded-2xl border border-blue-200 bg-blue-50 p-5 print:hidden">
                    <div className="flex flex-wrap items-center justify-between gap-4">
                      <div>
                        <p className="font-bold text-slate-900">
                          Lieferung kontrollieren
                        </p>
                        <p className="mt-1 text-sm text-slate-600">
                          Hake jeden Sammelschein ab, sobald du ihn bei der Lieferung gefunden hast.
                        </p>
                      </div>
                      <span className="rounded-full bg-white px-4 py-2 font-bold text-blue-800">
                        {anzahlBestaetigt} von {anzahlSammelscheine} kontrolliert
                      </span>
                    </div>
                    {lieferungVollstaendigKontrolliert && (
                      <div className="mt-4 rounded-xl bg-green-100 p-4 font-bold text-green-800">
                        ✅ Lieferung vollständig kontrolliert
                      </div>
                    )}
                  </div>
                )}
                {lieferschein.sammelscheine.length ===
                  0 && (
                  <div className="mt-8 rounded-xl bg-yellow-50 p-5 text-yellow-800">
                    Zu diesem Lieferschein wurden keine
                    Sammelscheine gefunden.
                  </div>
                )}
                {lieferschein.sammelscheine.length >
                  0 && (
                  <div className="mt-8 space-y-4">
                    {lieferschein.sammelscheine.map(
                      (sammelschein) => (
                        <div
                          key={sammelschein.id}
                          className="break-inside-avoid rounded-2xl border border-slate-200 bg-white p-5 shadow-sm print:rounded-none print:shadow-none"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-4">
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-3">
                                {darfLieferungKontrollieren && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void sammelscheinBestaetigungUmschalten(
                                        sammelschein.id,
                                      )
                                    }
                                    disabled={bestaetigungWirdGespeichert !== null}
                                    className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border-2 text-xl font-bold ${
                                      sammelscheinBestaetigungen[sammelschein.id]?.bestaetigt
                                        ? "border-green-600 bg-green-600 text-white"
                                        : "border-slate-300 bg-white text-slate-400"
                                    } disabled:cursor-not-allowed disabled:opacity-60`}
                                  >
                                    {bestaetigungWirdGespeichert === sammelschein.id
                                      ? "…"
                                      : sammelscheinBestaetigungen[sammelschein.id]?.bestaetigt
                                        ? "✓"
                                        : ""}
                                  </button>
                                )}
                                <div>
                                  <h3 className="font-bold text-slate-900">
                                    Sammelschein{" "}
                                    {sammelschein.nummer}
                                  </h3>
                                  {darfLieferungKontrollieren &&
                                    sammelscheinBestaetigungen[sammelschein.id]?.bestaetigt && (
                                    <p className="mt-1 text-xs font-semibold text-green-700">
                                      Kontrolliert
                                      {sammelscheinBestaetigungen[sammelschein.id]?.bestaetigtAm
                                        ? ` · ${datumFormatieren(
                                            sammelscheinBestaetigungen[sammelschein.id]
                                              .bestaetigtAm as string,
                                          )}`
                                        : ""}
                                    </p>
                                  )}
                                </div>
                              </div>
                              <div className="mt-3 space-y-1 text-slate-600">
                                {sammelschein.positionen
                                  .length === 0 && (
                                  <p>
                                    Keine Positionen
                                    gefunden
                                  </p>
                                )}
                                {sammelschein.positionen.map(
                                  (position) => {
                                    const positionsFotos =
                                      fotosFuerPosition(
                                        position.id,
                                      );
                                    return (
                                      <div
                                        key={
                                          position.id
                                        }
                                        className="rounded-lg border border-slate-200 p-3"
                                      >
                                        <p className="font-medium text-slate-800">
                                          {position.menge}{" "}
                                          {artikelText(
                                            position,
                                          )}
                                        </p>
                                        {positionsFotos.length >
                                          0 && (
                                          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 print:hidden">
                                            {positionsFotos.map(
                                              (foto) => (
                                                <div
                                                  key={
                                                    foto.id
                                                  }
                                                  className="overflow-hidden rounded-xl border border-slate-200 bg-white"
                                                >
                                                  <a
                                                    href={
                                                      foto.signierteUrl
                                                    }
                                                    target="\_blank"
                                                    rel="noreferrer"
                                                    className="block"
                                                  >
                                                    <img
                                                      src={
                                                        foto.signierteUrl
                                                      }
                                                      alt={
                                                        foto.dateiname
                                                      }
                                                      className="h-48 w-full object-cover"
                                                    />
                                                  </a>
                                                  <div className="p-3">
                                                    <p className="truncate text-xs text-slate-600">
                                                      {
                                                        foto.dateiname
                                                      }
                                                    </p>
                                                    {aktuellerBenutzer?.rolle ===
                                                      "admin" && (
                                                      <button
                                                        type="button"
                                                        onClick={() =>
                                                          void fotoLoeschen(
                                                            foto,
                                                          )
                                                        }
                                                        disabled={
                                                          fotoWirdGeloescht !==
                                                          null
                                                        }
                                                        className="mt-3 w-full rounded-lg bg-red-700 px-3 py-2 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-60"
                                                      >
                                                        {fotoWirdGeloescht ===
                                                        foto.id
                                                          ? "Foto wird gelöscht ..."
                                                          : "Foto löschen"}
                                                      </button>
                                                    )}
                                                  </div>
                                                </div>
                                              ),
                                            )}
                                          </div>
                                        )}
                                        {positionsFotos.length ===
                                          0 && (
                                          <p className="mt-2 text-xs text-slate-400 print:hidden">
                                            Kein Foto vorhanden
                                          </p>
                                        )}
                                      </div>
                                    );
                                  },
                                )}
                              </div>
                            </div>
                            <p className="font-bold text-green-700 print:text-slate-900">
                              {geldFormatieren(
                                sammelschein.preis,
                              )}
                            </p>
                          </div>
                        </div>
                      ),
                    )}
                  </div>
                )}
                <div className="mt-8 break-inside-avoid">
                  <LieferscheinStatistik
                    anzahlSammelscheine={
                      lieferschein.sammelscheine.length
                    }
                    gesamtTeile={gesamtTeile}
                    gesamtBetrag={gesamtBetrag}
                  />
                </div>
                <div className="mt-6 break-inside-avoid rounded-2xl bg-slate-950 p-6 text-white print:rounded-none print:border-2 print:border-slate-950 print:bg-white print:text-slate-950">
                  <div className="flex flex-wrap items-end justify-between gap-4">
                    <div>
                      <p className="text-xs font-bold uppercase tracking-[0.18em] text-cyan-300 print:text-slate-500">
                        Gesamt
                      </p>
                      <p className="mt-2 text-sm text-slate-300 print:text-slate-600">
                        {lieferschein.sammelscheine.length} Sammelscheine · {gesamtTeile} Teile
                      </p>
                    </div>
                    <p className="text-3xl font-black tracking-tight">
                      {geldFormatieren(gesamtBetrag)}
                    </p>
                  </div>
                </div>
                <div className="mt-12 hidden border-t border-slate-300 pt-5 text-xs text-slate-500 print:flex print:items-center print:justify-between">
                  <p>Erstellt mit Washly</p>
                  <p>{lieferschein.nummer}</p>
                </div>
              </div>
            </>
          )}
      </section>
      <style jsx global>{`
        @media print {
          @page {
            size: A4;
            margin: 18mm;
          }
          body {
            background: white;
          }
          button,
          a {
            display: none !important;
          }
        }
      `}</style>
      </main>
    </ZugriffsSchutz>
  );
}