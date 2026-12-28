import { Suspense } from "react";
import { saveFirmwareInfo } from "@/app/admin/actions/settings";
import { Flash } from "@/components/admin/flash";
import { AdminGate } from "@/components/admin/gate";
import { FormError, TextField } from "@/components/admin/settings/fields";
import { readDraft } from "@/components/admin/settings/read-draft";
import { SettingsNav } from "@/components/admin/settings/settings-nav";
import { SubmitButton } from "@/components/ui/submit-button";
import { todayMadrid } from "@/lib/admin/firmware";
import { formKey, formState } from "@/lib/admin/form-draft";
import { formatDate } from "@/lib/admin/format";
import { getAdminSupabase } from "@/lib/admin/supabase";
import { format } from "@/lib/firmware";

type Info = { latest_firmware: number; latest_source_url: string; latest_verified_at: string; stale_after_days: number };

async function LatestFirmware({ searchParams }: { searchParams: PageProps<"/admin/ajustes/firmware">["searchParams"] }) {
  const supabase = await getAdminSupabase();
  const draft = await readDraft(searchParams);
  const { data, error } = await supabase
    .from("firmware_info")
    .select("latest_firmware, latest_source_url, latest_verified_at, stale_after_days")
    .maybeSingle();
  if (error) return <p role="alert">No se han podido cargar los datos de firmware.</p>;
  const info = data as Info | null;
  const today = todayMadrid();
  const state = formState(draft, formKey("firmware-info"));
  return (
    <section aria-labelledby="ultimo" className="flex flex-col gap-3">
      <h2 id="ultimo" className="text-lg font-semibold">Último firmware</h2>
      {info ? (
        <>
          <p className="text-sm text-muted-foreground">
            Ahora: <strong className="text-foreground">{format(info.latest_firmware)}</strong>, verificado el {formatDate(info.latest_verified_at)} ·{" "}
            <a href={info.latest_source_url} rel="noopener noreferrer" className="underline underline-offset-2">fuente</a>
          </p>
          <form
            key={`${state.draft?.nonce ?? ""}${JSON.stringify(info)}`}
            action={saveFirmwareInfo}
            noValidate
            className="flex flex-col gap-4"
          >
            <FormError state={state} />
            <div className="flex flex-wrap items-start gap-4">
              <TextField
                state={state}
                name="latest_firmware"
                label="Versión"
                saved={format(info.latest_firmware)}
                inputMode="decimal"
                help="El último firmware que ha publicado Sony; el radar no responde sobre versiones posteriores."
              />
              <TextField
                state={state}
                name="latest_source_url"
                label="Fuente (https)"
                wrapper="sm:w-80"
                type="url"
                saved={info.latest_source_url}
                help="Página que confirma esa versión; se muestra enlazada junto a ella."
              />
              <TextField
                state={state}
                name="latest_verified_at"
                label="Verificado el"
                type="date"
                max={today}
                saved={info.latest_verified_at}
                help="El día en que comprobaste la versión; se muestra junto a la fuente."
              />
              <TextField
                state={state}
                name="stale_after_days"
                label="Días hasta considerar desfasada una verificación"
                type="number"
                min={1}
                saved={info.stale_after_days}
                help="Pasados esos días, una entrada de la matriz se avisa como desfasada y conviene revisarla."
              />
            </div>
            <div>
              <SubmitButton pendingText="Guardando…">Guardar último firmware</SubmitButton>
            </div>
          </form>
        </>
      ) : (
        <p role="alert">No hay fila de último firmware en la base de datos.</p>
      )}
    </section>
  );
}

/** SPEC011 / RF7 — Latest published firmware and when a verification is stale. */
export default function FirmwareSettingsPage({ searchParams }: PageProps<"/admin/ajustes/firmware">) {
  return (
    <>
      <SettingsNav current="firmware" />
      <h1 className="text-2xl font-semibold">Firmware</h1>
      <Suspense fallback={null}>
        <Flash searchParams={searchParams} />
      </Suspense>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Cargando…</p>}>
        <AdminGate>{() => <LatestFirmware searchParams={searchParams} />}</AdminGate>
      </Suspense>
    </>
  );
}
