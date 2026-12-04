import { useMemo, useState } from "react";

import type { AdminOrder, AdminRequest, OrderStatus } from "@/lib/api/orders.functions";
import { formatTL } from "./catalog";
import { followUpDue } from "./panel-kurumsal";
import { countsAsSale, daysAgo, formatDate, istDay, istRanges, needsPreparing, parseUtc, statusLabel } from "./panel-utils";

interface Props {
  orders: AdminOrder[];
  requests: AdminRequest[];
  onKurumsal: () => void;
  onGo: (filter: OrderStatus | "hazirlanacak" | "hepsi", code?: string) => void;
}

function sum(list: AdminOrder[]) {
  return { revenue: list.reduce((s, o) => s + o.total, 0), count: list.length };
}

/** Özet: ciro, hazırlanacaklar, son 14 gün ve en çok satanlar. */
export function PanelOzet({ orders, requests, onKurumsal, onGo }: Props) {
  const kurumsalDue = requests.filter((r) => followUpDue(r)).length;
  const kurumsalNew = requests.filter((r) => r.status === "yeni").length;
  const havaleWaiting = requests.flatMap((r) => r.quotes).filter((q) => q.status === "onaylandi" && q.paymentMethod === "havale").length;
  const [withTest, setWithTest] = useState(false);
  const hasTest = orders.some((o) => o.testPayment);

  const data = useMemo(() => {
    const sales = orders.filter((o) => countsAsSale(o) && (withTest || !o.testPayment));
    const byDay = new Map<string, AdminOrder[]>();
    for (const o of sales) {
      const key = istDay(parseUtc(o.createdAt));
      byDay.set(key, [...(byDay.get(key) ?? []), o]);
    }
    const { today, monday, month } = istRanges();
    const since = (start: string) => sales.filter((o) => istDay(parseUtc(o.createdAt)) >= start);
    const days = Array.from({ length: 14 }, (_, i) => {
      const key = daysAgo(13 - i);
      return { key, ...sum(byDay.get(key) ?? []) };
    });
    const maxDay = Math.max(1, ...days.map((d) => d.revenue));
    const top = new Map<string, number>();
    for (const o of since(month)) {
      for (const it of o.items) top.set(it.name, (top.get(it.name) ?? 0) + it.qty);
    }
    return {
      today: sum(since(today)),
      week: sum(since(monday)),
      month: sum(since(month)),
      prepare: orders.filter(needsPreparing).length,
      shipped: orders.filter((o) => o.status === "kargoda").length,
      waiting: orders.filter((o) => o.status === "odeme_bekliyor" && Date.now() - parseUtc(o.createdAt).getTime() < 86400000).length,
      failed: orders.filter((o) => o.status === "odeme_basarisiz" && Date.now() - parseUtc(o.createdAt).getTime() < 7 * 86400000).length,
      days,
      maxDay,
      top: [...top.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6),
      latest: orders.filter((o) => !["odeme_bekliyor", "odeme_basarisiz"].includes(o.status)).slice(0, 6),
    };
  }, [orders, withTest]);

  return (
    <div className="es-ozet">
      <div className="es-ozet__cards">
        <button className="es-ozet__card es-ozet__card--alert" data-zero={data.prepare === 0} onClick={() => onGo("hazirlanacak")} type="button">
          <span className="es-ozet__label">Hazırlanacak</span>
          <strong className="es-ozet__big">{data.prepare}</strong>
          <span className="es-ozet__sub">{data.prepare > 0 ? "Listeye git →" : "Bekleyen sipariş yok"}</span>
        </button>
        <div className="es-ozet__card">
          <span className="es-ozet__label">Bugün</span>
          <strong className="es-ozet__big">{formatTL(data.today.revenue)}</strong>
          <span className="es-ozet__sub">{data.today.count} sipariş</span>
        </div>
        <div className="es-ozet__card">
          <span className="es-ozet__label">Bu hafta</span>
          <strong className="es-ozet__big">{formatTL(data.week.revenue)}</strong>
          <span className="es-ozet__sub">{data.week.count} sipariş</span>
        </div>
        <div className="es-ozet__card">
          <span className="es-ozet__label">Bu ay</span>
          <strong className="es-ozet__big">{formatTL(data.month.revenue)}</strong>
          <span className="es-ozet__sub">
            {data.month.count} sipariş{data.month.count > 0 ? ` · ortalama ${formatTL(data.month.revenue / data.month.count)}` : ""}
          </span>
        </div>
      </div>

      <div className="es-ozet__notes">
        {kurumsalNew > 0 ? (
          <button className="es-ozet__pill es-ozet__pill--hot" onClick={onKurumsal} type="button">
            Yeni kurumsal talep: {kurumsalNew}
          </button>
        ) : null}
        {kurumsalDue > 0 ? (
          <button className="es-ozet__pill es-ozet__pill--hot" onClick={onKurumsal} type="button">
            Takip zamanı gelen kurumsal: {kurumsalDue}
          </button>
        ) : null}
        {havaleWaiting > 0 ? (
          <button className="es-ozet__pill" onClick={onKurumsal} type="button">
            Havalesi beklenen teklif: {havaleWaiting}
          </button>
        ) : null}
        {data.shipped > 0 ? (
          <button className="es-ozet__pill" onClick={() => onGo("kargoda")} type="button">
            Kargoda: {data.shipped}
          </button>
        ) : null}
        {data.waiting > 0 ? (
          <button className="es-ozet__pill" onClick={() => onGo("odeme_bekliyor")} type="button">
            Ödeme ekranında bekleyen (24 saat): {data.waiting}
          </button>
        ) : null}
        {data.failed > 0 ? (
          <button className="es-ozet__pill" onClick={() => onGo("odeme_basarisiz")} type="button">
            Başarısız ödeme (7 gün): {data.failed}
          </button>
        ) : null}
        {hasTest ? (
          <label className="es-check es-ozet__test" htmlFor="oz-test">
            <input checked={withTest} id="oz-test" onChange={(e) => setWithTest(e.target.checked)} type="checkbox" />
            <span>Test ödemelerini ciroya kat</span>
          </label>
        ) : null}
      </div>

      <div className="es-ozet__grid">
        <section className="es-ozet__box">
          <h2 className="es-ozet__title">Son 14 gün</h2>
          <div aria-label="Son 14 günün günlük cirosu" className="es-ozet__chart" role="img">
            {data.days.map((d) => (
              <div className="es-ozet__bar" key={d.key} title={`${d.key.slice(8, 10)}.${d.key.slice(5, 7)} · ${formatTL(d.revenue)} · ${d.count} sipariş`}>
                <i style={{ height: `${Math.max(d.revenue > 0 ? 4 : 1, (d.revenue / data.maxDay) * 100)}%` }} />
                <small>{d.key.slice(8, 10)}</small>
              </div>
            ))}
          </div>
        </section>
        <section className="es-ozet__box">
          <h2 className="es-ozet__title">Bu ay en çok satanlar</h2>
          {data.top.length === 0 ? (
            <p className="es-panel__empty">Bu ay henüz satış yok.</p>
          ) : (
            <ol className="es-ozet__top">
              {data.top.map(([name, qty]) => (
                <li key={name}>
                  <span>{name}</span>
                  <strong>{qty} adet</strong>
                </li>
              ))}
            </ol>
          )}
        </section>
        <section className="es-ozet__box es-ozet__box--wide">
          <h2 className="es-ozet__title">Son siparişler</h2>
          {data.latest.length === 0 ? (
            <p className="es-panel__empty">Henüz sipariş yok.</p>
          ) : (
            <ul className="es-ozet__latest">
              {data.latest.map((o) => (
                <li key={o.code}>
                  <button className="es-panel__code" onClick={() => onGo("hepsi", o.code)} type="button">
                    {o.code}
                  </button>
                  <span>{o.name}</span>
                  <span className="es-panel__muted">{formatDate(o.createdAt)}</span>
                  <span className="es-num">{formatTL(o.total)}</span>
                  <span className="es-ozet__status" data-status={o.status}>
                    {statusLabel(o.status)}
                    {o.testPayment ? " · test" : ""}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
