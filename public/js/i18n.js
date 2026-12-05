// Lightweight Multilingual Support (English / Kannada / Hindi)
const KS_I18N = {
  en: {
    nav_market: "🛒 Marketplace",
    nav_sell: "📷 Sell an Item (Live Cam)",
    nav_chat: "💬 Chat Platform",
    nav_logistics: "🚚 Logistics",
    nav_forecast: "📈 Forecast",
    nav_admin: "🛡️ Admin Moderation",
    market_heading: "🛒 Available Approved Farm Produce",
    orders_heading: "📦 My Orders & Delivery Tracking",
    logistics_heading: "🚚 Logistics Support & Route Optimization",
    forecast_heading: "📈 Crop Demand Forecasting"
  },
  kn: {
    nav_market: "🛒 ಮಾರುಕಟ್ಟೆ",
    nav_sell: "📷 ಬೆಳೆ ಮಾರಾಟ (ಲೈವ್ ಕ್ಯಾಮ್)",
    nav_chat: "💬 ಚಾಟ್ ವೇದಿಕೆ",
    nav_logistics: "🚚 ಸಾಗಣೆ ಮತ್ತು ಮಾರ್ಗ",
    nav_forecast: "📈 ಬೇಡಿಕೆ ಮುನ್ಸೂಚನೆ",
    nav_admin: "🛡️ ಆಡ್ಮಿನ್ ಅನುಮೋದನೆ",
    market_heading: "🛒 ಅನುಮೋದಿತ ಕೃಷಿ ಉತ್ಪನ್ನಗಳು",
    orders_heading: "📦 ನನ್ನ ಆರ್ಡರ್‌ಗಳು ಮತ್ತು ಸಾಗಣೆ",
    logistics_heading: "🚚 ಸಾಗಣೆ ಬೆಂಬಲ ಮತ್ತು ಮಾರ್ಗ ಯೋಜನೆ",
    forecast_heading: "📈 ಬೆಳೆ ಬೇಡಿಕೆ ಮುನ್ಸೂಚನೆ"
  },
  hi: {
    nav_market: "🛒 बाज़ार",
    nav_sell: "📷 फसल बेचें (लाइव कैम)",
    nav_chat: "💬 चैट प्लेटफ़ॉर्म",
    nav_logistics: "🚚 लॉजिस्टिक्स",
    nav_forecast: "📈 मांग पूर्वानुमान",
    nav_admin: "🛡️ एडमिन स्वीकृति",
    market_heading: "🛒 स्वीकृत कृषि उत्पाद",
    orders_heading: "📦 मेरे ऑर्डर और डिलीवरी ट्रैकिंग",
    logistics_heading: "🚚 लॉजिस्टिक्स सहायता और रूट अनुकूलन",
    forecast_heading: "📈 फसल मांग पूर्वानुमान"
  }
};

function applyLanguage(lang) {
  localStorage.setItem("krishi_lang", lang);
  const dict = KS_I18N[lang] || KS_I18N.en;
  document.querySelectorAll("[data-i18n]").forEach((el) => {
    const key = el.getAttribute("data-i18n");
    if (dict[key]) el.textContent = dict[key];
  });
}

document.addEventListener("DOMContentLoaded", () => {
  const saved = localStorage.getItem("krishi_lang") || "en";
  const sel = document.getElementById("langSwitcher");
  if (sel) {
    sel.value = saved;
    sel.addEventListener("change", (e) => applyLanguage(e.target.value));
  }
  applyLanguage(saved);
});
