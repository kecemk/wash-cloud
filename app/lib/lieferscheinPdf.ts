import { jsPDF } from "jspdf";
import { autoTable } from "jspdf-autotable";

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
  sammelschein_positionen: DatenbankPosition[] | null;
};

type DatenbankAnnahmestelle = {
  name: string;
};

export type PdfLieferschein = {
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
  sammelscheine: DatenbankSammelschein[] | null;
};

function zahlUmwandeln(
  wert: number | string | null | undefined,
) {
  const zahl =
    typeof wert === "number"
      ? wert
      : Number(
          String(wert ?? "0").replace(",", "."),
        );

  return Number.isFinite(zahl) ? zahl : 0;
}

function geldFormatieren(betrag: number) {
  return new Intl.NumberFormat("de-DE", {
    style: "currency",
    currency: "EUR",
  }).format(betrag);
}

function datumFormatieren(datum: string) {
  const wert = new Date(datum);

  if (Number.isNaN(wert.getTime())) {
    return "Unbekanntes Datum";
  }

  return wert.toLocaleString("de-DE", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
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

function statusFormatieren(status: string) {
  const bereinigt = status.trim();

  if (!bereinigt) {
    return "Unbekannt";
  }

  return (
    bereinigt.charAt(0).toUpperCase() +
    bereinigt.slice(1).toLowerCase()
  );
}

export function pdfErstellen(schein: PdfLieferschein) {
  const sammelscheine =
    schein.sammelscheine ?? [];

  const gesamtTeile =
    sammelscheine.reduce(
      (gesamt, sammelschein) =>
        gesamt +
        (
          sammelschein.sammelschein_positionen ??
          []
        ).reduce(
          (summe, position) =>
            summe + position.menge,
          0,
        ),
      0,
    );

  const gesamtBetrag =
    sammelscheine.reduce(
      (gesamt, sammelschein) =>
        gesamt +
        zahlUmwandeln(
          sammelschein.preis,
        ),
      0,
    );

  const firmenAdresse = [
    schein.einmalige_strasse,
    [schein.einmalige_plz, schein.einmaliger_ort].filter(Boolean).join(" "),
  ].filter(Boolean);


  const pdf = new jsPDF({ format: "a4", compress: true });
  const titel = `Lieferschein ${schein.nummer}`;
  pdf.setProperties({ title: titel, creator: "Washly" });
  pdf.setFontSize(19);
  pdf.text("Washly", 14, 17);

  const belegDaten = [
    ["Belegnummer", schein.nummer],
    ["Annahmestelle", annahmestellenNameErmitteln(schein.annahmestellen)],
    ["Fertiggestellt", datumFormatieren(schein.fertiggestellt_am ?? schein.erstellt_am)],
    ["Status", statusFormatieren(schein.status)],
  ];

  if (schein.einmalige_firma) {
    belegDaten.push([
      "Firma / Empfänger",
      [
        schein.einmalige_firma,
        schein.einmaliger_ansprechpartner,
        ...firmenAdresse,
        schein.einmalige_telefon,
        schein.einmalige_email,
      ].filter(Boolean).join("\n"),
    ]);
  }

  autoTable(pdf, {
    startY: 23,
    head: [["Lieferschein", ""]],
    body: belegDaten,
    styles: { overflow: "linebreak" },
    columnStyles: { 0: { cellWidth: 42, fontStyle: "bold" } },
  });

  const geldImPdf = (betrag: number) =>
    geldFormatieren(betrag).replace(/\s/g, " ");

  const zeilen = sammelscheine.flatMap((sammelschein) => {
    const positionen = sammelschein.sammelschein_positionen ?? [];
    if (positionen.length === 0) {
      return [[sammelschein.nummer, "Keine Positionen", "", "",
        geldImPdf(zahlUmwandeln(sammelschein.preis))]];
    }

    return positionen.map((position, index) => {
      const preis = position.einzelpreis === null
        ? null
        : zahlUmwandeln(position.einzelpreis);
      const summe = preis !== null
        ? geldImPdf(preis * position.menge)
        : index === positionen.length - 1
          ? geldImPdf(zahlUmwandeln(sammelschein.preis))
          : "—";

      return [
        index === 0 ? sammelschein.nummer : "",
        position.artikel,
        String(position.menge),
        preis === null ? "—" : geldImPdf(preis),
        summe,
      ];
    });
  });

  autoTable(pdf, {
    head: [["Sammelschein", "Artikel", "Menge", "Stückpreis", "Summe"]],
    body: zeilen,
    foot: [[
      { content: `${sammelscheine.length} Sammelscheine · ${gesamtTeile} Teile`, colSpan: 3 },
      "Gesamt",
      geldImPdf(gesamtBetrag),
    ]],
    showFoot: "lastPage",
    rowPageBreak: "avoid",
    styles: { overflow: "linebreak" },
    columnStyles: {
      2: { halign: "right" },
      3: { halign: "right" },
      4: { halign: "right" },
    },
  });

  const dateiname = titel.replace(/[<>:"/\\|?*]/g, "-") + ".pdf";
  return new File([pdf.output("blob")], dateiname, { type: "application/pdf" });
}

export function pdfBereitstellen(datei: File, herunterladen: boolean) {
  const url = URL.createObjectURL(datei);
  const link = document.createElement("a");
  link.href = url;

  if (herunterladen) {
    link.download = datei.name;
  } else {
    link.target = "_blank";
    link.rel = "noopener noreferrer";
  }

  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 120_000);
}
