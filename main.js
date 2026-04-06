
const cities = {
  barcelona: { name: 'Barcelona', country: 'Espanya 🇪🇸',   lat: 41.3874, lon:   2.1686, currency: 'EUR', currencySymbol: '€'   },
  london:    { name: 'London',    country: 'Regne Unit 🇬🇧', lat: 51.5074, lon:  -0.1278, currency: 'GBP', currencySymbol: '£'   },
  paris:     { name: 'Paris',     country: 'França 🇫🇷',     lat: 48.8566, lon:   2.3522, currency: 'EUR', currencySymbol: '€'   },
  suiza:     { name: 'Zurich',    country: 'Suïssa 🇨🇭',     lat: 47.3769, lon:   8.5417, currency: 'CHF', currencySymbol: 'CHF' },
  newyork:   { name: 'New York',  country: 'EUA 🇺🇸',        lat: 40.7128, lon: -74.0060, currency: 'USD', currencySymbol: '$'   },
  tokyo:     { name: 'Tokyo',     country: 'Japó 🇯🇵',       lat: 35.6762, lon: 139.6503, currency: 'JPY', currencySymbol: '¥'   }
};

const FALLBACK_RATES = { GBP: 0.8520, USD: 1.0820, JPY: 160.50, CHF: 0.9710, EUR: 1 };

let currentCity = null;
let currentRate = null;

const $ = id => document.getElementById(id);
const citySelect = $('citySelect'), dashboard = $('dashboard');
const loading = $('loading'), errorBanner = $('error-banner');
const errorMsg = $('error-msg'), eurInput = $('eurAmount');

citySelect.addEventListener('change', onCityChange);
$('convertBtn').addEventListener('click', onConvertClick);
eurInput.addEventListener('input', () => {
  if (!currentCity || currentRate === null) return;
  const v = parseFloat(eurInput.value);
  if (!isNaN(v) && v >= 0) renderConversion(v, currentRate, currentCity);
});
eurInput.addEventListener('keypress', e => { if (e.key === 'Enter') onConvertClick(); });

async function onCityChange() {
  const key = citySelect.value;
  if (!key) return hideDashboard();
  currentCity = cities[key];
  currentRate = null;
  showLoading(true); hideDashboard();
  try {
    const [wRes, rRes] = await Promise.allSettled([
      fetchWeather(currentCity.lat, currentCity.lon),
      fetchCurrencyRate(currentCity.currency)
    ]);
    const weather = wRes.status === 'fulfilled' ? wRes.value : null;
    const rate    = rRes.status === 'fulfilled' ? rRes.value : null;
    if (!weather) showError('No s\'han pogut carregar les dades meteorològiques.');
    if (rate === null && currentCity.currency !== 'EUR') showError('No s\'han pogut carregar el canvi de moneda.');
    renderDashboard(currentCity, weather, rate);
  } catch (err) {
    showError('Error carregant les dades. Comprova la connexió.');
    console.error(err);
  } finally {
    showLoading(false); showDashboard();
  }
}

async function fetchWeather(lat, lon) {
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,apparent_temperature,precipitation_probability,relative_humidity_2m,wind_speed_10m,weather_code&daily=temperature_2m_max,temperature_2m_min,weather_code,precipitation_probability_max&wind_speed_unit=kmh&timezone=auto&forecast_days=4`;
  const data = await fetch(url).then(r => { if (!r.ok) throw new Error(); return r.json(); });
  const c = data.current, d = data.daily;
  const forecast = [1,2,3].map(i => ({
    date: d.time[i], maxTemp: Math.round(d.temperature_2m_max[i]),
    minTemp: Math.round(d.temperature_2m_min[i]),
    rainProb: d.precipitation_probability_max[i], code: d.weather_code[i]
  }));
  return {
    temp: Math.round(c.temperature_2m), feelsLike: Math.round(c.apparent_temperature),
    humidity: c.relative_humidity_2m, wind: Math.round(c.wind_speed_10m),
    rainProb: c.precipitation_probability, weatherCode: c.weather_code, forecast
  };
}

async function tryFetch(url, extract) {
  try {
    const r = await fetch(url);
    if (r.ok) { const d = await r.json(); const v = extract(d); if (v) return v; }
  } catch (_) {}
  return null;
}

async function fetchCurrencyRate(cur) {
  if (cur === 'EUR') return 1;
  const rate =
    await tryFetch(`https://v6.frankfurter.app/latest?base=EUR&symbols=${cur}`,  d => d.rates?.[cur]) ??
    await tryFetch(`https://open.er-api.com/v6/latest/EUR`,                       d => d.rates?.[cur]) ??
    await tryFetch(`https://api.frankfurter.app/latest?from=EUR&to=${cur}`,       d => d.rates?.[cur]);
  if (rate) return rate;
  if (FALLBACK_RATES[cur]) { showError('API de divises no disponible. Taxes aproximades.'); return FALLBACK_RATES[cur]; }
  throw new Error(`Taxa no disponible per ${cur}`);
}

function renderDashboard(city, weather, rate) {
  currentRate = rate;
  $('city-name').textContent        = city.name;
  $('city-country').textContent     = city.country;
  $('summary-temp').textContent     = weather ? `${weather.temp}°C` : '—';
  $('summary-currency').textContent = city.currency;

  if (weather) {
    const rain = getRainInfo(weather.rainProb);
    $('weather-icon').textContent     = getWeatherIcon(weather.weatherCode);
    $('weather-temp').textContent     = `${weather.temp}°C`;
    $('weather-feels').textContent    = `${weather.feelsLike}°C`;
    $('weather-humidity').textContent = `${weather.humidity}%`;
    $('weather-wind').textContent     = `${weather.wind} km/h`;
    $('weather-desc').textContent     = getWeatherDesc(weather.weatherCode);
    const rainEl = $('weather-rain');
    rainEl.textContent = `${rain.label} (${weather.rainProb}%)`;
    rainEl.className   = `rain-badge ${rain.cssClass}`;
    renderForecast(weather.forecast);
  } else {
    ['weather-icon','weather-temp','weather-feels','weather-humidity','weather-wind','weather-desc']
      .forEach(id => $(id).textContent = '—');
    $('weather-rain').textContent = '—';
    $('forecast-grid').innerHTML  = '';
  }

  $('local-currency-code').textContent = city.currency;
  if (rate !== null) renderConversion(parseFloat(eurInput.value) || 100, rate, city);
  else {
    $('conversion-result').textContent = city.currency === 'EUR' ? 'Mateixa moneda (EUR)' : '—';
    $('conversion-rate').textContent   = '—';
  }
  renderTip(city, weather, rate);
}

function renderForecast(forecast) {
  const grid = $('forecast-grid');
  if (!grid || !forecast) return;
  const days = ['Diumenge','Dilluns','Dimarts','Dimecres','Dijous','Divendres','Dissabte'];
  grid.innerHTML = forecast.map(day => {
    const name = days[new Date(day.date + 'T12:00:00').getDay()];
    const rain = getRainInfo(day.rainProb);
    return `<div class="forecast-day">
      <span class="forecast-name">${name}</span>
      <span class="forecast-icon">${getWeatherIcon(day.code)}</span>
      <span class="forecast-temps"><strong>${day.maxTemp}°</strong><span>${day.minTemp}°</span></span>
      <span class="rain-badge ${rain.cssClass}" style="font-size:0.7rem;padding:0.1rem 0.5rem;">${day.rainProb}%</span>
    </div>`;
  }).join('');
}

function renderConversion(amount, rate, city) {
  if (city.currency === 'EUR') {
    $('conversion-result').textContent = `${amount.toLocaleString('es-ES', {minimumFractionDigits:2})} € (EUR)`;
    $('conversion-rate').textContent   = '1 EUR = 1 EUR (mateixa moneda)';
  } else {
    const conv = amount * rate;
    const display = city.currency === 'JPY'
      ? Math.round(conv).toLocaleString()
      : conv.toLocaleString('es-ES', {minimumFractionDigits:2, maximumFractionDigits:2});
    $('conversion-result').textContent = `${display} ${city.currencySymbol} (${city.currency})`;
    $('conversion-rate').textContent   = `1 EUR = ${city.currency === 'JPY' ? Math.round(rate) : parseFloat(rate).toFixed(4)} ${city.currency}`;
  }
  const el = $('conversion-result');
  el.classList.remove('value-updated'); void el.offsetWidth; el.classList.add('value-updated');
}

function onConvertClick() {
  if (!currentCity || currentRate === null) return;
  const amount = parseFloat(eurInput.value);
  if (isNaN(amount) || amount < 0) { showError('Introdueix una quantitat vàlida en EUR.'); return; }
  renderConversion(amount, currentRate, currentCity);
}

function renderTip(city, weather, rate) {
  let tip = '';
  if (weather) {
    if (weather.temp > 22)         tip = `☀️ Avui fa bon temps per passejar per ${city.name}! Temperatura agradable de ${weather.temp}°C.`;
    else if (weather.temp < 8)     tip = `🧥 la temperatura a ${city.name} és baixa (${weather.temp}°C).`;
    else if (weather.rainProb>=50) tip = `☂️ Hi ha un ${weather.rainProb}% de probabilitat de pluja a ${city.name}.`;
    else                           tip = `🌤 Fa un temps agradable a ${city.name} amb ${weather.temp}°C. Un bon moment també per passejar!`;
  }
  if (rate && city.currency !== 'EUR') {
    const ex = city.currency === 'JPY' ? Math.round(100*rate).toLocaleString() : (100*rate).toFixed(2);
    tip += `  100 EUR equivalen a ${ex} ${city.currency}.`;
  }
  $('travel-tip').textContent = tip || `✈️ Prepara't per gaudir de ${city.name}!`;
}

function getWeatherIcon(c) {
  if (c===0) return '☀️'; if ([1,2].includes(c)) return '🌤'; if (c===3) return '☁️';
  if ([45,48].includes(c)) return '🌫'; if ([51,53,55,61,63,65].includes(c)) return '🌧';
  if ([71,73,75,77].includes(c)) return '❄️'; if ([80,81,82].includes(c)) return '🌦';
  if ([95,96,99].includes(c)) return '⛈'; return '🌡️';
}

function getWeatherDesc(code) {
  return {
    0:'Cel clar', 1:'Principalment clar', 2:'Parcialment ennuvolat', 3:'Cobert',
    45:'Boira', 48:'Boira gelant', 51:'Plugim feble', 53:'Plugim moderat', 55:'Plugim dens',
    61:'Pluja feble', 63:'Pluja moderada', 65:'Pluja intensa', 71:'Neu feble', 73:'Neu moderada',
    75:'Neu intensa', 77:'Granissada', 80:'Ruixats febles', 81:'Ruixats moderats', 82:'Ruixats violents',
    95:'Tempesta', 96:'Tempesta amb calamarsa', 99:'Tempesta severa'
  }[code] || 'Condicions desconegudes';
}

function getRainInfo(p) {
  if (p<20) return { label:'☀ Sense pluja',              cssClass:'rain-none'   };
  if (p<40) return { label:'🌤 Possible pluja',           cssClass:'rain-low'    };
  if (p<65) return { label:'🌧 Possibles precipitacions', cssClass:'rain-medium' };
  return           { label:'⛈ Probable pluja',           cssClass:'rain-high'   };
}

function showLoading(show) { loading.classList.toggle('hidden', !show); }
function showDashboard()   { dashboard.classList.remove('hidden'); }
function hideDashboard()   { dashboard.classList.add('hidden'); }
function showError(msg)    { errorMsg.textContent = msg; errorBanner.classList.remove('hidden'); setTimeout(() => errorBanner.classList.add('hidden'), 5000); }
function dismissError()    { errorBanner.classList.add('hidden'); }