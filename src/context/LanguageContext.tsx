import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';

export type AppLanguage = 'en' | 'roman_ur';

const LANG_STORAGE_KEY = 'vyapar_app_language';

const ROMAN_URDU_DICT: Record<string, string> = {
  // Navigation & Sidebar
  'Dashboard': 'Dashboard',
  'Vaypar AI': 'Vaypar AI',
  'POS': 'POS',
  'POS / Billing': 'POS',
  'Stock': 'Stock',
  'Stock / Maal': 'Stock',
  'Payables': 'Payables',
  'Payables (Dena)': 'Payables',
  'Inventory': 'Maal / Stock',
  'Products': 'Products / Maal',
  'Khata': 'Khata',
  'Credit Ledger': 'Khata',
  'Revenue': 'Aamdani / Revenue',
  'Revenue Analytics': 'Aamdani Ka Hisab',
  'Reports': 'Reports',
  'Aarhat Reports': 'Aarhat Reports',
  'Expenses': 'Kharchay',
  'Expenses Tracker': 'Kharchon Ka Hisab',
  'Staff': 'Mulaazim / Staff',
  'Activity': 'Activity / Record',
  'Settings': 'Settings',
  'Customers': 'Gahak / Customers',
  'Exchange & Refund': 'Wapsi / Tabdeeli',
  'Custom Services': 'Khaas Khidmat',
  'Online Store': 'Online Dukaan',
  'Sign Out': 'Bahar Niklein',

  // Top Bar & Common Buttons
  'Add New Stock': 'Naya Stock Daalein',
  'Add New Product': 'Naya Maal Daalein',
  'Search here': 'Yahan talash karein...',
  'Cancel': 'Band Karein',
  'Save': 'Mehfooz Karein',
  'Save Changes': 'Tabdeeli Mehfooz Karein',
  'Save Business Settings': 'Karobar Settings Mehfooz Karein',
  'Migrate Business Category': 'Karobar Ki Qism Badlein',

  // Dashboard
  "Today's Sales": 'Aaj Ki Sale',
  'Total Orders': 'Kul Bills',
  'Total Products': 'Kul Maal / Items',
  'Customer Credit': 'Gahak Udhaar',
  'Net Profit': 'Khalis Munafa',

  // Settings
  'Website Language': 'Website Ki Zubaan',
  'Business Profile': 'Karobar Ki Tafseel',
  'Business Name': 'Karobar Ka Naam',
  'Phone Number': 'Phone Number',
  'Business Address': 'Karobar Ka Pata',

  // Commission Shop / Parchi / Khata / Reports
  'Parchi / Register Entry': 'Parchi / Register Indraj',
  'Hawala Number': 'Hawala Number',
  'Date (Tareekh)': 'Tareekh',
  'Customer Name & Phone': 'Gahak Ka Naam aur Phone',
  'Jins Maal (Commodity & Lot)': 'Jins Maal (Fasal aur Lot)',
  'Bag Type (باردانہ قسم)': 'Bori Ki Qism',
  'Tadaad Bori (Bags)': 'Tadaad Bori',
  'Kaanta Wazan (kg)': 'Kaanta Wazan (kg)',
  'Bardana Kaat (kg)': 'Bardana Kaat (kg)',
  'Kaat (kg, optional)': 'Kaat (kg, agar ho)',
  'Baqaya Wazan (kg)': 'Baqaya Wazan (kg)',
  'Saafi Wazan (Man + Kg)': 'Saafi Wazan (Man + Kg)',
  'Parchi Calculation': 'Parchi Ka Hisab',
  'Raqam (Rs)': 'Raqam (Rs)',
  'Total (Customer)': 'Kul Raqam (Gahak)',
  'Paid Now': 'Abhi Wasool',
  'Balance (Khata Lena)': 'Baqaya (Khata Lena)',
  'Save Parchi & Print Slip': 'Parchi Mehfooz Karein aur Print Karein',
  'Recent Parchis': 'Haaliya Parchiyan',
  'Cash-in-Hand': 'Hath Mein Cash',
  'Bank / Wallet Balance': 'Bank / Wallet Balance',
  'Receivables (Total Lena)': 'Kul Lena (Wasooli)',
  'Creditors Payable (Total Dena)': 'Kul Dena (Lene Dene Walay)',
  'Commission Income (Total)': 'Kul Commission Aamdani',
  'Active Stock Lots': 'Mojooda Stock Lots',
  'Weekly Totals (Current Week & Pichle Haftay)': 'Haftay Ka Hisab (Is Haftay aur Pichle Haftay)',
  'Khata Accounts (Zamindar · Customer · Aarhtiya)': 'Khata Accounts (Zamindar · Gahak · Aarhtiya)',
};

interface LanguageContextValue {
  lang: AppLanguage;
  isRomanUrdu: boolean;
  setLang: (next: AppLanguage) => Promise<void>;
  toggleLang: () => Promise<void>;
  t: (englishText: string) => string;
}

const LanguageContext = createContext<LanguageContextValue>({
  lang: 'en',
  isRomanUrdu: false,
  setLang: async () => {},
  toggleLang: async () => {},
  t: (text) => text,
});

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState<AppLanguage>('en');

  useEffect(() => {
    AsyncStorage.getItem(LANG_STORAGE_KEY)
      .then((saved) => {
        if (saved === 'en' || saved === 'roman_ur') {
          setLangState(saved);
        }
      })
      .catch(() => {});
  }, []);

  const setLang = useCallback(async (next: AppLanguage) => {
    setLangState(next);
    try {
      await AsyncStorage.setItem(LANG_STORAGE_KEY, next);
    } catch {}
  }, []);

  const toggleLang = useCallback(async () => {
    await setLang(lang === 'en' ? 'roman_ur' : 'en');
  }, [lang, setLang]);

  const t = useCallback(
    (englishText: string) => {
      if (lang === 'roman_ur') {
        return ROMAN_URDU_DICT[englishText] || englishText;
      }
      return englishText;
    },
    [lang]
  );

  return (
    <LanguageContext.Provider
      value={{ lang, isRomanUrdu: lang === 'roman_ur', setLang, toggleLang, t }}
    >
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage(): LanguageContextValue {
  return useContext(LanguageContext);
}
