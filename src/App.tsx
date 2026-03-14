import React, { useState, useMemo, useEffect } from 'react';
import { 
  LineChart, Line, BarChart, Bar, PieChart, Pie, Cell, 
  XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer 
} from 'recharts';
import { 
  LayoutDashboard, Star, TrendingUp, Users, MessageSquare, 
  Calendar, Filter, Search, Activity, Info, Download, Lock, Store
} from 'lucide-react';
import * as XLSX from 'xlsx';

// --- UTILITÁRIOS ---

// Parser simples e robusto para CSV, capaz de lidar com aspas duplas (padrão do Google Sheets)
function parseCSV(str: string) {
  const arr: string[][] = [];
  let quote = false;
  let row = 0, col = 0;
  for (let c = 0; c < str.length; c++) {
    let cc = str[c], nc = str[c+1];
    arr[row] = arr[row] || [];
    arr[row][col] = arr[row][col] || '';
    
    if (cc === '"' && quote && nc === '"') { arr[row][col] += cc; ++c; continue; }
    if (cc === '"') { quote = !quote; continue; }
    if (cc === ',' && !quote) { ++col; continue; }
    if (cc === '\r' && nc === '\n' && !quote) { ++row; col = 0; ++c; continue; }
    if (cc === '\n' && !quote) { ++row; col = 0; continue; }
    if (cc === '\r' && !quote) { ++row; col = 0; continue; }
    
    arr[row][col] += cc;
  }
  return arr;
}

// Formata WhatsApp para (DD) 9XXXX-XXXX caso venha apenas como números
function formatWhatsApp(wpp: string) {
  if (!wpp || wpp === 'N/A' || wpp.toLowerCase() === 'não informado') return 'Não informado';
  const num = wpp.replace(/\D/g, '');
  if (num.length === 11) {
    return `(${num.substring(0,2)}) ${num.substring(2,7)}-${num.substring(7,11)}`;
  } else if (num.length === 10) {
    return `(${num.substring(0,2)}) ${num.substring(2,6)}-${num.substring(6,10)}`;
  }
  return wpp;
}

// Cores do Dashboard
const COLORS = {
  promotor: '#10B981', // Verde
  neutro: '#F59E0B',   // Amarelo
  detrator: '#EF4444', // Vermelho
  primary: '#4F46E5',  // Indigo (Digital Advisor)
};

export default function Dashboard() {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loginError, setLoginError] = useState('');
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [logoError, setLogoError] = useState(false);

  const [data, setData] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  
  // Filtros
  const [selectedStore, setSelectedStore] = useState('Maracanaú');
  const [dateRange, setDateRange] = useState({ start: '', end: '' });
  const [categoryFilter, setCategoryFilter] = useState('Todos');
  const [searchTerm, setSearchTerm] = useState('');

  // Limites de Data baseados nos dados e no dia atual
  const dateLimits = useMemo(() => {
    const today = new Date().toISOString().split('T')[0];
    if (data.length === 0) return { min: today, max: today };
    
    const dates = data.map(item => item.data).sort();
    const minDate = dates[0]; 
    const maxDate = dates[dates.length - 1]; 
    
    return {
      min: minDate,
      max: maxDate < today ? maxDate : today
    };
  }, [data]);

  // --- BUSCA REAL NA PLANILHA GOOGLE SHEETS ---
  useEffect(() => {
    const fetchGoogleSheetsData = async () => {
      setLoading(true);
      try {
        // URL de exportação direta CSV do Google Sheets
        const sheetName = selectedStore === 'Maracanaú' ? 'notas - maracanau' : 'notas - conj. ceara';
        const encodedSheetName = encodeURIComponent(sheetName);
        const url = `https://docs.google.com/spreadsheets/d/1V1IX0bKewtXLn_cGGlezzFVTf2RNESckPluedBboJG0/gviz/tq?tqx=out:csv&sheet=${encodedSheetName}`;
        const response = await fetch(url);
        
        if (!response.ok) throw new Error('Falha ao conectar com o Google Sheets');
        
        const csvText = await response.text();
        const rows = parseCSV(csvText);
        
        if (rows.length < 2) {
          setData([]);
          setLoading(false);
          return;
        }

        const headers = rows[0].map(h => h.trim().toUpperCase());
        const parsedData = [];

        // A partir da linha 1 (ignorando o cabeçalho 0)
        for (let i = 1; i < rows.length; i++) {
          // Ignora linhas totalmente vazias ou curtas
          if (rows[i].length < headers.length || !rows[i].some(val => val.trim() !== '')) continue;
          
          const rowData: any = {};
          headers.forEach((header, index) => {
             rowData[header] = rows[i][index] ? rows[i][index].trim() : '';
          });
          
          const nota = Number(rowData['NOTA']);
          if (isNaN(nota)) continue; // Ignora se não houver nota válida

          // Converter Data (DD/MM/YYYY) para ISO (YYYY-MM-DD) para os filtros funcionarem
          let rawData = rowData['DATA'];
          let dataISO = rawData;
          if (rawData && rawData.includes('/')) {
            const parts = rawData.split('/');
            if (parts.length === 3) {
               dataISO = `${parts[2]}-${parts[1]}-${parts[0]}`;
            }
          }

          let motivo = rowData['MOTIVO'];
          if (!motivo || motivo === 'N/A') motivo = 'Não informado';
          
          let wpp = rowData['WHATSAPP'];

          parsedData.push({
            id: i,
            nota: nota,
            motivo: motivo,
            whatsapp: formatWhatsApp(wpp),
            data: dataISO,
            hora: rowData['HORA'] || '--:--'
          });
        }
        
        setData(parsedData);
      } catch (error) {
        console.error("Erro na integração com o banco de dados:", error);
        setData([]);
      } finally {
        setLoading(false);
      }
    };

    fetchGoogleSheetsData();
  }, [selectedStore]);

  // --- PROCESSAMENTO E FILTRAGEM DE DADOS ---
  const filteredData = useMemo(() => {
    return data.filter(item => {
      // Filtro de Data
      if (dateRange.start && item.data < dateRange.start) return false;
      if (dateRange.end && item.data > dateRange.end) return false;

      // Filtro de Categoria (NPS)
      if (categoryFilter !== 'Todos') {
        if (categoryFilter === 'Promotores' && item.nota < 9) return false;
        if (categoryFilter === 'Neutros' && (item.nota < 7 || item.nota > 8)) return false;
        if (categoryFilter === 'Detratores' && item.nota > 6) return false;
      }

      // Filtro de Busca (Motivo ou Whatsapp)
      if (searchTerm) {
        const searchLower = searchTerm.toLowerCase();
        return (
          item.motivo.toLowerCase().includes(searchLower) ||
          item.whatsapp.includes(searchLower)
        );
      }

      return true;
    });
  }, [data, dateRange, categoryFilter, searchTerm]);

  // --- CÁLCULO DE KPIs ---
  const kpis = useMemo(() => {
    const total = filteredData.length;
    if (total === 0) return { total: 0, media: '0.0', nps: 0, promotores: 0, neutros: 0, detratores: 0 };

    let somaNotas = 0;
    let promotores = 0;
    let neutros = 0;
    let detratores = 0;

    filteredData.forEach(item => {
      somaNotas += item.nota;
      if (item.nota >= 9) promotores++;
      else if (item.nota >= 7) neutros++;
      else detratores++;
    });

    const percentPromotores = (promotores / total) * 100;
    const percentDetratores = (detratores / total) * 100;
    const nps = Math.round(percentPromotores - percentDetratores);

    return {
      total,
      media: (somaNotas / total).toFixed(1),
      nps,
      promotores,
      neutros,
      detratores
    };
  }, [filteredData]);

  // --- DADOS PARA OS GRÁFICOS ---
  const chartData = useMemo(() => {
    const pieData = [
      { name: 'Promotores (9-10)', value: kpis.promotores, color: COLORS.promotor },
      { name: 'Neutros (7-8)', value: kpis.neutros, color: COLORS.neutro },
      { name: 'Detratores (0-6)', value: kpis.detratores, color: COLORS.detrator },
    ].filter(d => d.value > 0);

    const groupedByDate = filteredData.reduce((acc, item) => {
      if (!acc[item.data]) {
        acc[item.data] = { data: item.data, soma: 0, count: 0 };
      }
      acc[item.data].soma += item.nota;
      acc[item.data].count += 1;
      return acc;
    }, {} as Record<string, any>);

    const trendData = Object.values(groupedByDate)
      .map((d: any) => ({ data: formatDate(d.data), media: Number((d.soma / d.count).toFixed(1)) }))
      .sort((a, b) => a.data.localeCompare(b.data));

    const groupedByReason = filteredData.reduce((acc, item) => {
      if(item.motivo !== 'Não informado') {
        acc[item.motivo] = (acc[item.motivo] || 0) + 1;
      }
      return acc;
    }, {} as Record<string, number>);

    const reasonData = Object.entries(groupedByReason)
      .map(([motivo, quantidade]) => ({ motivo, quantidade: Number(quantidade) }))
      .sort((a, b) => b.quantidade - a.quantidade)
      .slice(0, 5); // Top 5

    return { pieData, trendData, reasonData };
  }, [filteredData, kpis]);

  // Função auxiliar para formatar data para exibição (DD/MM)
  function formatDate(dateStr: string) {
    if (!dateStr) return '';
    const parts = dateStr.split('-');
    if (parts.length !== 3) return dateStr;
    const [year, month, day] = parts;
    return `${day}/${month}`;
  }

  // Função auxiliar para exibir data completa na tabela (DD/MM/YYYY)
  function formatFullDate(dateStr: string) {
    if (!dateStr) return '';
    const parts = dateStr.split('-');
    if (parts.length !== 3) return dateStr;
    const [year, month, day] = parts;
    return `${day}/${month}/${year}`;
  }

  const getScoreColor = (nota: number) => {
    if (nota >= 9) return 'bg-emerald-100 text-emerald-800 border-emerald-200';
    if (nota >= 7) return 'bg-amber-100 text-amber-800 border-amber-200';
    return 'bg-rose-100 text-rose-800 border-rose-200';
  };

  const exportToExcel = () => {
    if (filteredData.length === 0) return;

    const exportData = filteredData.map(row => ({
      'Data': formatFullDate(row.data),
      'Hora': row.hora,
      'WhatsApp': row.whatsapp,
      'Nota': row.nota,
      'Motivo': row.motivo
    }));

    const worksheet = XLSX.utils.json_to_sheet(exportData);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Respostas');
    
    // Generate buffer and download
    XLSX.writeFile(workbook, 'pesquisa_satisfacao.xlsx');
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoggingIn(true);
    setLoginError('');
    
    try {
      const url = 'https://docs.google.com/spreadsheets/d/1V1IX0bKewtXLn_cGGlezzFVTf2RNESckPluedBboJG0/gviz/tq?tqx=out:csv&sheet=usuarios';
      const response = await fetch(url);
      
      if (!response.ok) throw new Error('Falha ao conectar com o servidor');
      
      const csvText = await response.text();
      const rows = parseCSV(csvText);
      
      let isValid = false;
      
      if (rows.length >= 2) {
        const headers = rows[0].map(h => h.trim().toLowerCase());
        const loginIdx = headers.indexOf('login');
        const senhaIdx = headers.indexOf('senha');
        
        if (loginIdx !== -1 && senhaIdx !== -1) {
          for (let i = 1; i < rows.length; i++) {
            if (rows[i].length > Math.max(loginIdx, senhaIdx)) {
              if (rows[i][loginIdx].trim() === username && rows[i][senhaIdx].trim() === password) {
                isValid = true;
                break;
              }
            }
          }
        }
      }

      if (isValid) {
        setIsAuthenticated(true);
      } else {
        setLoginError('Usuário ou senha incorretos.');
      }
    } catch (error) {
      console.error("Erro na validação de login:", error);
      setLoginError('Erro ao validar credenciais. Tente novamente.');
    } finally {
      setIsLoggingIn(false);
    }
  };

  if (!isAuthenticated) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4 font-sans">
        <div className="bg-white p-8 rounded-2xl shadow-lg max-w-md w-full border border-slate-100">
          <div className="flex flex-col items-center mb-8">
            {!logoError ? (
              <img 
                src="/logo.png" 
                alt="Digital Advisor Logo" 
                className="h-16 mb-2 object-contain"
                onError={() => setLogoError(true)}
              />
            ) : (
              <div className="flex flex-col items-center">
                <div className="bg-indigo-600 p-3 rounded-xl mb-4">
                  <Activity className="h-8 w-8 text-white" />
                </div>
                <h1 className="text-2xl font-bold text-slate-900">Digital Advisor</h1>
              </div>
            )}
            <p className="text-slate-500 mt-1 font-medium">Dashboard Sushi Love</p>
          </div>

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Usuário</label>
              <input 
                type="text" 
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="w-full px-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 outline-none transition-all"
                placeholder="Digite seu usuário"
                required
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Senha</label>
              <input 
                type="password" 
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full px-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 outline-none transition-all"
                placeholder="Digite sua senha"
                required
              />
            </div>
            
            {loginError && (
              <p className="text-rose-500 text-sm font-medium flex items-center gap-1.5 mt-2">
                <Info className="h-4 w-4" />
                {loginError}
              </p>
            )}

            <button 
              type="submit"
              disabled={isLoggingIn}
              className="w-full bg-indigo-600 hover:bg-indigo-700 text-white font-medium py-2.5 rounded-lg transition-colors mt-6 flex justify-center items-center gap-2 disabled:opacity-70 disabled:cursor-not-allowed"
            >
              {isLoggingIn ? (
                <>
                  <Activity className="h-4 w-4 animate-spin" />
                  Validando...
                </>
              ) : (
                <>
                  <Lock className="h-4 w-4" />
                  Acessar Dashboard
                </>
              )}
            </button>
          </form>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="flex h-screen w-full items-center justify-center bg-slate-50">
        <div className="flex flex-col items-center gap-4">
          <Activity className="h-10 w-10 animate-spin text-indigo-600" />
          <p className="text-slate-500 font-medium">A sincronizar com a base de dados...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800 font-sans">
      <header className="bg-white border-b border-slate-200 sticky top-0 z-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between items-center h-16">
            <div className="flex items-center gap-2">
              {!logoError ? (
                <img 
                  src="/logo.png" 
                  alt="Digital Advisor Logo" 
                  className="h-10 object-contain"
                  onError={() => setLogoError(true)}
                />
              ) : (
                <>
                  <div className="bg-indigo-600 p-2 rounded-lg">
                    <Activity className="h-5 w-5 text-white" />
                  </div>
                  <div className="flex flex-col">
                    <span className="text-xs text-slate-500 font-semibold uppercase tracking-wider leading-tight">Powered by</span>
                    <span className="text-lg font-bold text-slate-900 leading-tight">Digital Advisor</span>
                  </div>
                </>
              )}
            </div>

            <div className="flex items-center gap-3">
              <div className="text-right hidden sm:block">
                <span className="text-sm text-slate-500 block">Dashboard do Cliente</span>
                <span className="text-base font-bold text-slate-800">Sushi Love</span>
              </div>
              <div className="h-10 w-10 rounded-full bg-orange-100 flex items-center justify-center border border-orange-200">
                <Star className="h-5 w-5 text-orange-600" />
              </div>
            </div>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
              <LayoutDashboard className="h-6 w-6 text-indigo-600" />
              Pesquisa de Satisfação
            </h1>
            <p className="text-sm text-slate-500 mt-1">Analise o feedback dos clientes do Sushi Love.</p>
          </div>

          <div className="flex flex-wrap items-center gap-3 w-full lg:w-auto">
            <div className="relative">
              <select 
                className="appearance-none pl-10 pr-10 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 outline-none bg-white cursor-pointer font-medium text-slate-700"
                value={selectedStore}
                onChange={(e) => setSelectedStore(e.target.value)}
              >
                <option value="Maracanaú">Loja Maracanaú</option>
                <option value="Conj. Ceará">Loja Conj. Ceará</option>
              </select>
              <Store className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-indigo-600 pointer-events-none" />
              <Filter className="h-4 w-4 absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
            </div>

            <div className="relative flex-grow md:flex-grow-0">
              <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input 
                type="text" 
                placeholder="Pesquisar motivo ou número..."
                className="w-full pl-9 pr-4 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 outline-none transition-all"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
            </div>

            <div className="flex items-center gap-2 bg-white">
              <input 
                type="date" 
                className="px-3 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 outline-none text-slate-600"
                value={dateRange.start}
                min={dateLimits.min}
                max={dateLimits.max}
                onChange={(e) => setDateRange({ ...dateRange, start: e.target.value })}
                title="Data inicial"
              />
              <span className="text-slate-400 text-sm font-medium">até</span>
              <input 
                type="date" 
                className="px-3 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 outline-none text-slate-600"
                value={dateRange.end}
                min={dateRange.start || dateLimits.min}
                max={dateLimits.max}
                onChange={(e) => setDateRange({ ...dateRange, end: e.target.value })}
                title="Data final"
              />
            </div>

            <div className="relative">
              <select 
                className="appearance-none pl-4 pr-10 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 outline-none bg-white cursor-pointer"
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
              >
                <option value="Todos">Todas as Notas</option>
                <option value="Promotores">Promotores (9-10)</option>
                <option value="Neutros">Neutros (7-8)</option>
                <option value="Detratores">Detratores (0-6)</option>
              </select>
              <Filter className="h-4 w-4 absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm flex flex-col justify-between">
            <div className="flex justify-between items-start">
              <div>
                <div className="flex items-center gap-1.5">
                  <p className="text-sm font-medium text-slate-500">Total de Respostas</p>
                  <div className="group relative flex items-center">
                    <Info className="h-3.5 w-3.5 text-slate-400 cursor-help hover:text-indigo-500 transition-colors" />
                    <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 w-48 p-2 bg-slate-800 text-white text-xs rounded-lg opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all z-20 shadow-lg text-center">
                      Número total de avaliações recebidas no período selecionado.
                      <div className="absolute top-full left-1/2 -translate-x-1/2 border-4 border-transparent border-t-slate-800"></div>
                    </div>
                  </div>
                </div>
                <h3 className="text-3xl font-bold text-slate-900 mt-1">{kpis.total}</h3>
              </div>
              <div className="p-2 bg-indigo-50 rounded-lg">
                <Users className="h-5 w-5 text-indigo-600" />
              </div>
            </div>
            <p className="text-xs text-slate-500 mt-4">No período selecionado</p>
          </div>

          <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm flex flex-col justify-between">
            <div className="flex justify-between items-start">
              <div>
                <div className="flex items-center gap-1.5">
                  <p className="text-sm font-medium text-slate-500">Nota Média</p>
                  <div className="group relative flex items-center">
                    <Info className="h-3.5 w-3.5 text-slate-400 cursor-help hover:text-indigo-500 transition-colors" />
                    <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 w-48 p-2 bg-slate-800 text-white text-xs rounded-lg opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all z-20 shadow-lg text-center">
                      Média aritmética de todas as notas dadas pelos clientes.
                      <div className="absolute top-full left-1/2 -translate-x-1/2 border-4 border-transparent border-t-slate-800"></div>
                    </div>
                  </div>
                </div>
                <h3 className="text-3xl font-bold text-slate-900 mt-1">{kpis.media} <span className="text-lg text-slate-400 font-normal">/ 10</span></h3>
              </div>
              <div className="p-2 bg-amber-50 rounded-lg">
                <Star className="h-5 w-5 text-amber-500 fill-amber-500" />
              </div>
            </div>
            <p className="text-xs text-slate-500 mt-4">Média simples das avaliações</p>
          </div>

          <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm flex flex-col justify-between relative">
            <div className="absolute inset-0 overflow-hidden rounded-xl pointer-events-none">
              <div className="absolute -bottom-4 -right-4 opacity-5">
                <Activity className="h-24 w-24" />
              </div>
            </div>
            <div className="flex justify-between items-start relative z-10">
              <div>
                <div className="flex items-center gap-1.5">
                  <p className="text-sm font-medium text-slate-500">NPS Score</p>
                  <div className="group relative flex items-center">
                    <Info className="h-3.5 w-3.5 text-slate-400 cursor-help hover:text-indigo-500 transition-colors" />
                    <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 w-56 p-2 bg-slate-800 text-white text-xs rounded-lg opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all z-20 shadow-lg text-center">
                      Net Promoter Score: % de Promotores (notas 9-10) menos % de Detratores (notas 0-6).
                      <div className="absolute top-full left-1/2 -translate-x-1/2 border-4 border-transparent border-t-slate-800"></div>
                    </div>
                  </div>
                </div>
                <h3 className={`text-3xl font-bold mt-1 ${kpis.nps >= 50 ? 'text-emerald-600' : kpis.nps > 0 ? 'text-amber-500' : 'text-rose-600'}`}>
                  {kpis.nps}
                </h3>
              </div>
              <div className="p-2 bg-slate-50 rounded-lg">
                <TrendingUp className="h-5 w-5 text-slate-600" />
              </div>
            </div>
            <p className="text-xs text-slate-500 mt-4 relative z-10">% Promotores - % Detratores</p>
          </div>

          <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm flex flex-col justify-between">
            <div className="flex justify-between items-start">
              <div className="w-full">
                <div className="flex items-center gap-1.5">
                  <p className="text-sm font-medium text-slate-500">Estado Geral</p>
                  <div className="group relative flex items-center">
                    <Info className="h-3.5 w-3.5 text-slate-400 cursor-help hover:text-indigo-500 transition-colors" />
                    <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 w-48 p-2 bg-slate-800 text-white text-xs rounded-lg opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all z-20 shadow-lg text-center">
                      Distribuição visual das avaliações entre Promotores, Neutros e Detratores.
                      <div className="absolute top-full left-1/2 -translate-x-1/2 border-4 border-transparent border-t-slate-800"></div>
                    </div>
                  </div>
                </div>
                <div className="mt-2 flex h-4 w-full rounded-full overflow-hidden bg-slate-100">
                  <div style={{ width: `${(kpis.promotores/kpis.total)*100}%` }} className="bg-emerald-500" title="Promotores"></div>
                  <div style={{ width: `${(kpis.neutros/kpis.total)*100}%` }} className="bg-amber-400" title="Neutros"></div>
                  <div style={{ width: `${(kpis.detratores/kpis.total)*100}%` }} className="bg-rose-500" title="Detratores"></div>
                </div>
              </div>
            </div>
            <div className="flex justify-between text-xs text-slate-500 mt-4">
              <span className="flex items-center gap-1"><div className="w-2 h-2 rounded-full bg-emerald-500"></div> {kpis.promotores} Promotores</span>
              <span className="flex items-center gap-1"><div className="w-2 h-2 rounded-full bg-rose-500"></div> {kpis.detratores} Detratores</span>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm lg:col-span-2">
            <h3 className="text-base font-bold text-slate-800 mb-6 flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-indigo-600" />
              Evolução da Média de Satisfação
            </h3>
            <div className="h-64 w-full">
              {chartData.trendData.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={chartData.trendData} margin={{ top: 5, right: 20, bottom: 5, left: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                    <XAxis dataKey="data" axisLine={false} tickLine={false} tick={{ fontSize: 12, fill: '#64748B' }} dy={10} />
                    <YAxis domain={[0, 10]} axisLine={false} tickLine={false} tick={{ fontSize: 12, fill: '#64748B' }} dx={-10} />
                    <Tooltip 
                      contentStyle={{ borderRadius: '8px', border: 'none', boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)' }}
                      labelStyle={{ fontWeight: 'bold', color: '#1E293B', marginBottom: '4px' }}
                    />
                    <Line type="monotone" dataKey="media" stroke={COLORS.primary} strokeWidth={3} dot={{ r: 4, strokeWidth: 2 }} activeDot={{ r: 6 }} name="Nota Média" />
                  </LineChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-full flex items-center justify-center text-slate-400 text-sm">Dados insuficientes para este período.</div>
              )}
            </div>
          </div>

          <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
            <h3 className="text-base font-bold text-slate-800 mb-2 flex items-center gap-2">
              <PieChart className="h-4 w-4 text-indigo-600" />
              Distribuição de Notas
            </h3>
            <div className="h-64 w-full flex flex-col justify-center">
              {chartData.pieData.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={chartData.pieData}
                      cx="50%"
                      cy="50%"
                      innerRadius={60}
                      outerRadius={80}
                      paddingAngle={5}
                      dataKey="value"
                    >
                      {chartData.pieData.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip 
                      contentStyle={{ borderRadius: '8px', border: 'none', boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)' }}
                      itemStyle={{ color: '#1E293B', fontWeight: '500' }}
                    />
                    <Legend verticalAlign="bottom" height={36} iconType="circle" wrapperStyle={{ fontSize: '12px', color: '#64748B' }} />
                  </PieChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-full flex items-center justify-center text-slate-400 text-sm">Sem avaliações no momento.</div>
              )}
            </div>
          </div>

          <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm lg:col-span-3">
            <h3 className="text-base font-bold text-slate-800 mb-6 flex items-center gap-2">
              <MessageSquare className="h-4 w-4 text-indigo-600" />
              Principais Motivos Mencionados
            </h3>
            <div className="h-72 w-full">
               {chartData.reasonData.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData.reasonData} layout="vertical" margin={{ top: 5, right: 30, left: 20, bottom: 5 }}>
                    <CartesianGrid strokeDasharray="3 3" horizontal={true} vertical={false} stroke="#E2E8F0" />
                    <XAxis type="number" hide />
                    <YAxis dataKey="motivo" type="category" axisLine={false} tickLine={false} tick={{ fontSize: 12, fill: '#475569' }} width={220} />
                    <Tooltip 
                      cursor={{fill: '#F1F5F9'}}
                      contentStyle={{ borderRadius: '8px', border: 'none', boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)' }}
                    />
                    <Bar dataKey="quantidade" fill={COLORS.primary} radius={[0, 4, 4, 0]} barSize={24} name="Qtd. Menções">
                      {chartData.reasonData.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={COLORS.primary} opacity={1 - (index * 0.15)} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
               ) : (
                 <div className="h-full flex items-center justify-center text-slate-400 text-sm">Sem motivos registados ou apenas vazios.</div>
               )}
            </div>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex justify-between items-center bg-slate-50/50">
            <h3 className="text-base font-bold text-slate-800">Detalhe das Respostas</h3>
            <div className="flex items-center gap-3">
              <span className="text-xs font-medium text-slate-500 bg-slate-100 px-2 py-1 rounded-md">{filteredData.length} registos</span>
              <button 
                onClick={exportToExcel}
                disabled={filteredData.length === 0}
                className="flex items-center gap-1.5 text-xs font-medium text-indigo-600 bg-indigo-50 hover:bg-indigo-100 px-3 py-1.5 rounded-md transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                title="Exportar para Excel"
              >
                <Download className="h-3.5 w-3.5" />
                Exportar XLSX
              </button>
            </div>
          </div>
          
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="text-xs text-slate-500 uppercase bg-slate-50/50 border-b border-slate-200">
                <tr>
                  <th scope="col" className="px-6 py-4 font-semibold">Data e Hora</th>
                  <th scope="col" className="px-6 py-4 font-semibold">WhatsApp Cliente</th>
                  <th scope="col" className="px-6 py-4 font-semibold text-center">Nota</th>
                  <th scope="col" className="px-6 py-4 font-semibold">Motivo Apontado</th>
                </tr>
              </thead>
              <tbody>
                {filteredData.length > 0 ? (
                  filteredData.map((row) => (
                    <tr key={row.id} className="bg-white border-b border-slate-100 hover:bg-slate-50 transition-colors">
                      <td className="px-6 py-4 whitespace-nowrap">
                        <div className="flex flex-col">
                          <span className="font-medium text-slate-700">{formatFullDate(row.data)}</span>
                          <span className="text-slate-400 text-xs flex items-center gap-1 mt-0.5"><Calendar className="h-3 w-3"/> {row.hora}</span>
                        </div>
                      </td>
                      <td className="px-6 py-4 font-medium text-slate-600">
                        {row.whatsapp}
                      </td>
                      <td className="px-6 py-4 text-center">
                        <span className={`inline-flex items-center justify-center px-2.5 py-1 rounded-md text-sm font-bold border ${getScoreColor(row.nota)}`}>
                          {row.nota}
                        </span>
                      </td>
                      <td className="px-6 py-4 text-slate-600">
                        {row.motivo}
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan="4" className="px-6 py-12 text-center text-slate-500">
                      Nenhuma resposta encontrada para os filtros aplicados.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
        
        <footer className="py-6 text-center text-sm text-slate-400">
          <p>© {new Date().getFullYear()} Desenvolvido por <strong className="text-indigo-600 font-semibold">Digital Advisor</strong>. Todos os direitos reservados.</p>
        </footer>

      </main>
    </div>
  );
}