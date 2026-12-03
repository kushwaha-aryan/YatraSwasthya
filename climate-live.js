/* Optional live climate + air snapshot for YatraSwasthya.
   Source: Open-Meteo forecast API and the Open-Meteo air-quality API (CAMS modelled data).
   This is a convenience feed, NOT an official CPCB / IMD / government source. It is
   always labelled as modelled in the UI, and the curated/manual values remain editable.
   No personal data is sent: only a place name and coordinates. */
(function () {
  "use strict";

  const GEO = "https://geocoding-api.open-meteo.com/v1/search";
  const WEATHER = "https://api.open-meteo.com/v1/forecast";
  const AIR = "https://air-quality-api.open-meteo.com/v1/air-quality";

  function usAqiCategory(aqi) {
    const v = Number(aqi);
    if (!Number.isFinite(v)) return "";
    if (v <= 50) return "Good";
    if (v <= 100) return "Moderate";
    if (v <= 150) return "Unhealthy for sensitive groups";
    if (v <= 200) return "Unhealthy";
    if (v <= 300) return "Very unhealthy";
    return "Hazardous";
  }

  async function getJSON(url) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    try {
      const resp = await fetch(url, { signal: controller.signal, headers: { Accept: "application/json" } });
      if (!resp.ok) throw new Error("The weather source returned an error (" + resp.status + ").");
      return await resp.json();
    } catch (e) {
      if (e && e.name === "AbortError") throw new Error("The weather source timed out. Try again.");
      throw e;
    } finally {
      clearTimeout(timer);
    }
  }

  async function geocode(place) {
    const url = GEO + "?name=" + encodeURIComponent(place) + "&count=5&language=en&format=json";
    const data = await getJSON(url);
    return (Array.isArray(data.results) ? data.results : []).map((r) => ({
      name: r.name,
      admin1: r.admin1 || "",
      country: r.country || "",
      latitude: r.latitude,
      longitude: r.longitude,
    }));
  }

  function round(v, dp) {
    const n = Number(v);
    if (!Number.isFinite(n)) return null;
    const f = Math.pow(10, dp == null ? 1 : dp);
    return Math.round(n * f) / f;
  }

  async function climateFor(place) {
    const name = String(place || "").trim();
    if (!name) throw new Error("Add a place or home city first.");
    const places = await geocode(name);
    if (!places.length) throw new Error('No place matched "' + name + '". Try a city name, for example "Delhi" or "Nairobi".');
    const p = places[0];
    const qs = "latitude=" + p.latitude + "&longitude=" + p.longitude + "&timezone=auto";
    const notes = [];

    const [wRes, aRes] = await Promise.allSettled([
      getJSON(WEATHER + "?current=temperature_2m,relative_humidity_2m,apparent_temperature&" + qs),
      getJSON(AIR + "?current=pm2_5,us_aqi&" + qs),
    ]);

    let tempC = null, humidityPct = null, feelsC = null, aqi = null, pm25 = null, asOf = "";
    if (wRes.status === "fulfilled" && wRes.value && wRes.value.current) {
      const c = wRes.value.current;
      tempC = round(c.temperature_2m, 1);
      humidityPct = round(c.relative_humidity_2m, 0);
      feelsC = round(c.apparent_temperature, 1);
      if (c.time) asOf = String(c.time).slice(0, 10);
    } else {
      notes.push("Weather values were not available.");
    }
    if (aRes.status === "fulfilled" && aRes.value && aRes.value.current) {
      const c = aRes.value.current;
      aqi = round(c.us_aqi, 0);
      pm25 = round(c.pm2_5, 1);
      if (!asOf && c.time) asOf = String(c.time).slice(0, 10);
      if (aqi == null) notes.push("AQI was not available for this location.");
    } else {
      notes.push("Air-quality values were not available.");
    }
    if (tempC == null && humidityPct == null && aqi == null && pm25 == null) {
      throw new Error("The weather and air sources did not return values for this place. Try again later or enter values manually.");
    }

    const label = [p.name, p.admin1, p.country].filter(Boolean).filter((x, i, a) => a.indexOf(x) === i).join(", ");
    return {
      place: label,
      lat: p.latitude,
      lon: p.longitude,
      tempC,
      humidityPct,
      feelsC,
      aqi: aqi != null ? aqi : null,
      aqiCategory: usAqiCategory(aqi),
      pm25,
      asOf: asOf || new Date().toISOString().slice(0, 10),
      scale: "US AQI (EPA)",
      source: "Open-Meteo weather forecast + CAMS/Open-Meteo air quality (modelled; not an official CPCB/IMD/government source)",
      notes,
      match: places.length > 1 ? places.slice(1, 4).map((x) => [x.name, x.admin1, x.country].filter(Boolean).join(", ")) : [],
    };
  }

  window.LIVE = { climateFor, geocode, usAqiCategory };
})();
