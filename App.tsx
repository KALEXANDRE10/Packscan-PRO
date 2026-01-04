
import React, { useState, useEffect, useRef, useMemo } from 'react';
import { 
  Plus, Download, ArrowLeft, Loader2, Scan, Trash2, ChevronRight, Upload, 
  Settings, Save, Mail, LayoutList, Camera, MapPin, Edit2, CheckCircle2, 
  Store, Map as MapUi, Send, Tag, Box, Building, LogOut, ShieldCheck, BarChart3, FileText,
  X, PieChart, MapPinned, Layers, UserCircle2, Users, Search, Filter, Lock, 
  CheckCircle, AlertCircle, Briefcase, Share2, Copy, FileJson
} from 'lucide-react';
import { InspectionList, ProductEntry, ListStatus, User, AnalyticsStats } from './types';
import { SmartScanner } from './components/CameraCapture';
import { ManualUpload } from './components/ManualUpload';
import { extractDataFromPhotos } from './services/geminiService';
import * as XLSX from 'xlsx';

const getCnpjRoot = (cnpj: string) => {
  if (!cnpj) return "";
  const digits = cnpj.replace(/\D/g, '');
  return digits.length >= 8 ? digits.substring(0, 8) : digits;
};

const getStatusColor = (status: ListStatus | string) => {
  switch (status) {
    case 'executing': return 'bg-blue-50 text-blue-600 border-blue-100';
    case 'waiting_ic': return 'bg-amber-50 text-amber-600 border-amber-100';
    case 'approved': return 'bg-emerald-50 text-emerald-600 border-emerald-100';
    default: return 'bg-slate-50 text-slate-500 border-slate-200';
  }
};

const getStatusLabel = (status: ListStatus | string) => {
  switch (status) {
    case 'executing': return 'EM CAMPO';
    case 'waiting_ic': return 'AGUARDANDO IC';
    case 'approved': return 'APROVADO';
    default: return typeof status === 'string' ? status.toUpperCase() : 'PENDENTE';
  }
};

const generateId = () => Math.random().toString(36).substring(2, 9) + Date.now().toString(36);

const App: React.FC = () => {
  // Auth State
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [isLoginView, setIsLoginView] = useState(true);
  const [authForm, setAuthForm] = useState({ name: '', email: '', password: '', role: 'auditor' as 'admin' | 'auditor' });
  const [systemUsers, setSystemUsers] = useState<User[]>([]);

  // App State
  const [lists, setLists] = useState<InspectionList[]>([]);
  const [internalBase, setInternalBase] = useState<string[]>([]);
  const [baseInput, setBaseInput] = useState("");
  const [icEmail, setIcEmail] = useState("klebersonj10@hotmail.com");
  
  const [activeView, setActiveView] = useState<'home' | 'create-list' | 'list-detail' | 'scanner' | 'gallery-upload' | 'settings' | 'reports' | 'admin-console' | 'master-table'>('home');
  const [currentListId, setCurrentListId] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [listForm, setListForm] = useState({ name: '', establishment: '', city: '', inspector: '' });
  const [previewImg, setPreviewImg] = useState<string | null>(null);
  const [editingEntry, setEditingEntry] = useState<{listId: string, entry: ProductEntry} | null>(null);
  
  const isInitialMount = useRef(true);

  // Computed: Stats filtered by user role
  const stats = useMemo((): AnalyticsStats => {
    const userLists = currentUser?.role === 'admin' ? lists : lists.filter(l => l.inspectorId === currentUser?.id);
    const allEntries = userLists.flatMap(l => l.entries);
    const cityCounts: Record<string, number> = {};
    const estCounts: Record<string, number> = {};
    const typeMap: Record<string, number> = { 'POTE': 0, 'COPO': 0, 'BALDE': 0, 'OUTROS': 0 };
    const moldMap: Record<string, number> = { 'TERMOFORMADO': 0, 'INJETADO': 0 };
    
    userLists.forEach(l => {
      const cityName = l.city.toUpperCase().trim() || "NÃO INFORMADO";
      const estName = l.establishment.toUpperCase().trim() || "NÃO INFORMADO";
      cityCounts[cityName] = (cityCounts[cityName] || 0) + l.entries.length;
      estCounts[estName] = (estCounts[estName] || 0) + l.entries.length;
      
      l.entries.forEach(e => {
        const type = (e.data.tipoEmbalagem || 'POTE').toUpperCase();
        if (typeMap[type] !== undefined) typeMap[type]++;
        else typeMap['OUTROS']++;

        const mold = (e.data.moldagem || '').toUpperCase();
        if (mold.includes('TERMOFORMADO')) moldMap['TERMOFORMADO']++;
        else if (mold.includes('INJETADO')) moldMap['INJETADO']++;
      });
    });

    return {
      totalEntries: allEntries.length,
      newProspects: allEntries.filter(e => e.isNewProspect).length,
      approvedCount: allEntries.filter(e => e.reviewStatus === 'approved').length,
      citiesCount: Object.keys(cityCounts).length,
      establishmentsCount: Object.keys(estCounts).length,
      cityBreakdown: Object.entries(cityCounts).map(([name, count]) => ({ name, count })).sort((a,b) => b.count - a.count),
      establishmentBreakdown: Object.entries(estCounts).map(([name, count]) => ({ name, count })).sort((a,b) => b.count - a.count),
      topBrands: [],
      typeDistribution: Object.entries(typeMap).map(([type, count]) => ({ type, count })),
      moldingDistribution: Object.entries(moldMap).map(([type, count]) => ({ type, count }))
    };
  }, [lists, currentUser]);

  const currentList = useMemo(() => lists.find(l => l.id === currentListId), [lists, currentListId]);

  // Load Data
  useEffect(() => {
    const savedLists = localStorage.getItem('packscan_v1_lists');
    const savedBase = localStorage.getItem('packscan_v1_base');
    const savedUser = localStorage.getItem('packscan_user');
    const savedIcEmail = localStorage.getItem('packscan_ic_email');
    const savedUsers = localStorage.getItem('packscan_system_users');

    if (savedLists) setLists(JSON.parse(savedLists) as InspectionList[]);
    if (savedUsers) setSystemUsers(JSON.parse(savedUsers) as User[]);
    if (savedUser) {
      try {
        const parsed = JSON.parse(savedUser);
        if (parsed && typeof parsed === 'object') setCurrentUser(parsed);
      } catch (e) { console.error("User storage error"); }
    }
    if (savedIcEmail) setIcEmail(savedIcEmail);
    if (savedBase) {
      const parsed = JSON.parse(savedBase) as string[];
      setInternalBase(parsed);
      setBaseInput(parsed.join('\n'));
    }
    isInitialMount.current = false;
  }, []);

  // Save Data
  useEffect(() => {
    if (!isInitialMount.current) {
      localStorage.setItem('packscan_v1_lists', JSON.stringify(lists));
      localStorage.setItem('packscan_system_users', JSON.stringify(systemUsers));
      if (currentUser) {
        localStorage.setItem('packscan_user', JSON.stringify(currentUser));
      }
      localStorage.setItem('packscan_ic_email', icEmail);
    }
  }, [lists, currentUser, icEmail, systemUsers]);

  const handleLogout = () => {
    localStorage.removeItem('packscan_user');
    setCurrentUser(null);
    setActiveView('home');
    setCurrentListId(null);
  };

  const handleAuth = (e: React.FormEvent) => {
    e.preventDefault();
    if (isLoginView) {
      const user = systemUsers.find(u => u.email === authForm.email && u.password === authForm.password);
      if (user) {
        setCurrentUser(user);
        setActiveView('home');
      } else {
        alert("E-mail ou senha incorretos.");
      }
    } else {
      const newUser: User = { 
        id: generateId(), 
        name: authForm.name.toUpperCase(), 
        email: authForm.email, 
        password: authForm.password,
        role: systemUsers.length === 0 ? 'admin' : 'auditor', 
        createdAt: new Date().toISOString()
      };
      setSystemUsers(prev => [...prev, newUser]);
      setCurrentUser(newUser);
      setActiveView('home');
      alert(`Conta criada como: ${newUser.role === 'admin' ? 'Administrador' : 'Responsável pela Lista'}`);
    }
  };

  const updateUserRole = (userId: string, newRole: 'admin' | 'auditor') => {
    if (!currentUser || currentUser.role !== 'admin') return;
    setSystemUsers(prev => prev.map(u => u.id === userId ? { ...u, role: newRole } : u));
    if (currentUser.id === userId) setCurrentUser(prev => prev ? { ...prev, role: newRole } : null);
  };

  const deleteUser = (userId: string) => {
    if (!currentUser || currentUser.role !== 'admin') return;
    if (userId === currentUser.id) {
      alert("Você não pode excluir seu próprio perfil administrador.");
      return;
    }
    if (window.confirm("Bloquear acesso deste usuário permanentemente?")) {
      setSystemUsers(prev => prev.filter(u => u.id !== userId));
    }
  };

  const handleCreateList = (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) return;
    const newList: InspectionList = {
      id: generateId(),
      name: listForm.name.toUpperCase(),
      establishment: listForm.establishment.toUpperCase(),
      city: listForm.city.toUpperCase(),
      inspectorName: currentUser.name,
      inspectorId: currentUser.id,
      createdAt: new Date().toLocaleString('pt-BR'),
      entries: [],
      isClosed: false,
      status: 'executing'
    };
    setLists(prev => [newList, ...prev]);
    setCurrentListId(newList.id);
    setActiveView('list-detail');
    setListForm({ name: '', establishment: '', city: '', inspector: '' });
  };

  const handleReviewItem = (listId: string, entryId: string, status: 'approved' | 'rejected') => {
    if (currentUser?.role !== 'admin') return;
    setLists(prev => prev.map(l => l.id === listId ? {
      ...l,
      entries: l.entries.map(e => e.id === entryId ? { ...e, reviewStatus: status } : e)
    } : l));
  };

  const deleteEntry = (listId: string, entryId: string) => {
    if (window.confirm("Deseja excluir este item permanentemente?")) {
      setLists(prev => prev.map(l => l.id === listId ? {
        ...l, 
        entries: l.entries.filter(e => e.id !== entryId)
      } : l));
    }
  };

  const handleSendToIC = (list: InspectionList) => {
    if (list.entries.length === 0) {
      alert("Adicione pelo menos um item à lista antes de enviar.");
      return;
    }

    const subject = encodeURIComponent(`PackScan: Nova Lista para Segmentação - ${list.name}`);
    const body = encodeURIComponent(
      `Olá,\n\nUma nova lista de prospecção foi finalizada e está disponível para segmentação no aplicativo.\n\n` +
      `DETALHES DA LISTA:\n` +
      `- Nome: ${list.name}\n` +
      `- PDV: ${list.establishment}\n` +
      `- Cidade: ${list.city}\n` +
      `- Responsável: ${list.inspectorName}\n` +
      `- Quantidade de SKUs: ${list.entries.length}\n\n` +
      `Favor acessar o console administrativo para revisão e aprovação.`
    );

    window.location.href = `mailto:${icEmail}?subject=${subject}&body=${body}`;
    
    setLists(prev => prev.map(l => l.id === list.id ? { ...l, status: 'waiting_ic' } : l));
    alert("Notificação preparada!");
  };

  const exportExcel = (list: InspectionList) => {
    const data = list.entries.map(e => ({
      'RAZÃO SOCIAL': e.data.razaoSocial,
      'CNPJ': e.data.cnpj.join(', '),
      'MARCA': e.data.marca,
      'DESCRIÇÃO (SKU)': e.data.descricaoProduto,
      'CONTEÚDO': e.data.conteudo,
      'ENDEREÇO': e.data.endereco,
      'CEP': e.data.cep,
      'TELEFONE': e.data.telefone,
      'SITE': e.data.site,
      'FABRICANTE EMBALAGEM': e.data.fabricanteEmbalagem,
      'MOLDAGEM': e.data.moldagem,
      'FORMATO': e.data.formatoEmbalagem,
      'TIPO': e.data.tipoEmbalagem,
      'MODELO': e.data.modeloEmbalagem,
      'NOME DA LISTA': list.name,
      'ESTABELECIMENTO (PDV)': list.establishment,
      'CIDADE': list.city,
      'RESPONSÁVEL': list.inspectorName,
      'DATA LEITURA': e.checkedAt,
      'STATUS IC': e.reviewStatus.toUpperCase(),
      'PROSPECT NOVO': e.isNewProspect ? 'SIM' : 'NÃO'
    }));
    const ws = XLSX.utils.json_to_sheet(data);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Levantamento");
    XLSX.writeFile(wb, `PackScan_${list.name}_${list.city}.xlsx`);
  };

  const exportJson = (list: InspectionList) => {
    const dataStr = JSON.stringify(list, null, 2);
    const blob = new Blob([dataStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `PackScan_${list.name}_${list.city}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const copyEntryToClipboard = (entry: ProductEntry) => {
    const text = JSON.stringify(entry.data, null, 2);
    navigator.clipboard.writeText(text);
    alert("Dados do SKU copiados como JSON!");
  };

  const shareSKU = async (entry: ProductEntry) => {
    const summary = `*PackScan Pro - Prospecção*\n\n*Empresa:* ${entry.data.razaoSocial}\n*Produto:* ${entry.data.marca} - ${entry.data.descricaoProduto}\n*Fabricante:* ${entry.data.fabricanteEmbalagem}\n*Tecnologia:* ${entry.data.moldagem}\n\nEnviado via PackScan Pro.`;
    
    if (navigator.share) {
      try {
        await navigator.share({
          title: 'Prospecção Técnica',
          text: summary
        });
      } catch (e) { console.error("Erro ao compartilhar", e); }
    } else {
      const win = window.open(`https://wa.me/?text=${encodeURIComponent(summary)}`, '_blank');
      if (win) win.focus();
    }
  };

  const processPhotos = async (photos: string[]) => {
    if (!currentListId || !currentUser) return;
    setIsProcessing(true);
    try {
      const data = await extractDataFromPhotos(photos);
      const isNew = !data.cnpj.some(c => internalBase.includes(getCnpjRoot(c)));
      const entry: ProductEntry = { 
        id: generateId(), 
        listId: currentListId,
        photos, 
        data, 
        isNewProspect: isNew, 
        checkedAt: new Date().toLocaleString('pt-BR'),
        reviewStatus: 'pending',
        inspectorId: currentUser.id
      };
      setLists(prev => prev.map(l => l.id === currentListId ? { ...l, entries: [entry, ...l.entries] } : l));
      setActiveView('list-detail');
    } catch (err) {
      alert("Falha técnica na análise via IA. Tente fotos com melhor iluminação.");
    } finally { setIsProcessing(false); }
  };

  const filteredLists = currentUser?.role === 'admin' ? lists : lists.filter(l => l.inspectorId === currentUser?.id);

  if (!currentUser) {
    return (
      <div className="min-h-screen bg-slate-900 flex items-center justify-center p-6 sm:p-10 font-sans">
        <div className="bg-white w-full max-w-md rounded-[45px] p-8 md:p-14 shadow-2xl border-t-[12px] border-blue-600 animate-in zoom-in duration-300">
          <div className="text-center mb-10">
             <div className="bg-blue-600 w-20 h-20 rounded-[28px] flex items-center justify-center mx-auto mb-6 shadow-xl shadow-blue-500/20"><Scan className="w-10 h-10 text-white" /></div>
             <div className="flex items-center justify-center gap-2 mb-2">
                <h1 className="text-3xl font-black uppercase italic text-slate-900 tracking-tighter">PackScan <span className="text-blue-600">Pro</span></h1>
                <span className="bg-blue-50 text-blue-600 px-2 py-0.5 rounded-lg text-[8px] font-black border border-blue-200">V1.5 BETA</span>
             </div>
             <p className="text-[9px] font-black text-slate-400 uppercase tracking-[0.3em]">{isLoginView ? 'Autenticação de Acesso' : 'Cadastro de Novo Usuário'}</p>
          </div>

          <form onSubmit={handleAuth} className="space-y-6">
             {!isLoginView && (
               <div className="space-y-1">
                  <label className="text-[9px] font-black text-slate-400 uppercase ml-4">Nome Completo</label>
                  <input required placeholder="JOÃO SILVA" value={authForm.name} onChange={e => setAuthForm({...authForm, name: e.target.value})} className="w-full bg-slate-50 border-2 border-slate-100 p-5 rounded-[22px] font-bold text-xs uppercase outline-none focus:border-blue-500 transition-all"/>
               </div>
             )}
             <div className="space-y-1">
                <label className="text-[9px] font-black text-slate-400 uppercase ml-4">E-mail Corporativo</label>
                <input required type="email" placeholder="nome@empresa.com" value={authForm.email} onChange={e => setAuthForm({...authForm, email: e.target.value})} className="w-full bg-slate-50 border-2 border-slate-100 p-5 rounded-[22px] font-bold text-xs outline-none focus:border-blue-500 transition-all"/>
             </div>
             <div className="space-y-1">
                <label className="text-[9px] font-black text-slate-400 uppercase ml-4">Senha</label>
                <div className="relative">
                  <input required type="password" placeholder="••••••••" value={authForm.password} onChange={e => setAuthForm({...authForm, password: e.target.value})} className="w-full bg-slate-50 border-2 border-slate-100 p-5 rounded-[22px] font-bold text-xs outline-none focus:border-blue-500 transition-all"/>
                  <Lock className="absolute right-6 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-300" />
                </div>
             </div>

             <button type="submit" className="w-full bg-slate-900 text-white py-6 rounded-[25px] font-black uppercase text-[10px] tracking-widest shadow-2xl active:scale-95 transition-all mt-4 hover:bg-blue-600">
               {isLoginView ? 'Entrar no Sistema' : 'Finalizar Cadastro'}
             </button>
          </form>

          <div className="mt-8 text-center">
            <button onClick={() => setIsLoginView(!isLoginView)} className="text-[10px] font-black text-blue-600 uppercase hover:underline">
              {isLoginView ? 'Não tem conta? Cadastre-se' : 'Já tem conta? Faça Login'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 pb-48 text-slate-900 font-sans selection:bg-blue-100 selection:text-blue-900">
      <header className="bg-white/95 backdrop-blur-md border-b border-slate-200 sticky top-0 z-[500] px-6 py-4 shadow-sm">
        <div className="max-w-7xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-4 cursor-pointer group" onClick={() => { setActiveView('home'); setCurrentListId(null); }}>
            <div className="bg-blue-600 p-2.5 rounded-2xl shadow-lg group-hover:scale-110 transition-transform"><Scan className="w-5 h-5 text-white" /></div>
            <div className="flex flex-col">
              <h1 className="text-xl font-black uppercase italic tracking-tight leading-none">PackScan <span className="text-blue-600">Pro</span></h1>
              <span className="text-[7px] font-black text-slate-400 uppercase mt-0.5 tracking-[0.2em]">Enterprise Beta</span>
            </div>
          </div>
          <div className="flex items-center gap-6">
            <div className="text-right hidden sm:block">
              <div className="flex items-center gap-3 justify-end">
                  <p className="text-xs font-black text-slate-900 uppercase leading-none">{currentUser.name}</p>
                  <span className={`px-2.5 py-0.5 rounded-lg text-[8px] font-black uppercase tracking-widest border ${currentUser.role === 'admin' ? 'bg-emerald-50 text-emerald-600 border-emerald-200' : 'bg-blue-50 text-blue-600 border-blue-200'}`}>
                    {currentUser.role === 'admin' ? 'ADMIN' : 'RESPONSÁVEL'}
                  </span>
              </div>
              <p className="text-[8px] font-bold text-slate-400 uppercase mt-1 tracking-widest">{currentUser.email}</p>
            </div>
            <button type="button" onClick={() => setActiveView('settings')} className="p-3 bg-slate-100 text-slate-600 rounded-2xl hover:bg-slate-200 transition-all shadow-sm active:scale-90" title="Configurações">
                <Settings className="w-5 h-5"/>
            </button>
            <button type="button" onClick={handleLogout} className="p-3 bg-rose-50 text-rose-600 rounded-2xl hover:bg-rose-600 hover:text-white border border-rose-100 transition-all shadow-sm active:scale-90" title="Sair">
                <LogOut className="w-5 h-5"/>
            </button>
          </div>
        </div>
      </header>

      {isProcessing && (
        <div className="fixed inset-0 bg-slate-900/90 backdrop-blur-md z-[2000] flex items-center justify-center animate-in fade-in">
          <div className="bg-white p-12 rounded-[50px] text-center shadow-2xl border-[10px] border-blue-600 max-w-sm mx-auto">
            <div className="relative w-20 h-20 mx-auto mb-8">
              <Loader2 className="w-full h-full text-blue-600 animate-spin" />
              <div className="absolute inset-0 flex items-center justify-center"><Scan className="w-6 h-6 text-blue-400" /></div>
            </div>
            <h2 className="text-2xl font-black uppercase italic tracking-tighter">Analisando Embalagem</h2>
            <p className="text-[10px] font-bold text-slate-400 uppercase mt-4 leading-relaxed tracking-widest">Extraindo dados técnicos via IA Gemini</p>
          </div>
        </div>
      )}

      <main className="max-w-7xl mx-auto px-6 py-10">
        
        {activeView === 'home' && (
          <div className="space-y-10 animate-in fade-in">
            <div className="bg-white p-10 rounded-[50px] border border-slate-200 shadow-sm flex flex-col lg:flex-row justify-between items-center gap-8">
              <div>
                <h1 className="text-4xl font-black text-slate-900 uppercase italic tracking-tighter leading-none">Painel de Operações</h1>
                <p className="text-slate-400 font-bold uppercase text-[9px] tracking-[0.4em] mt-4 flex items-center gap-3">
                  <MapUi className="w-4 h-4 text-blue-500"/> {currentUser.role === 'admin' ? 'Visão Consolidada de Toda a Área' : 'Minhas Coletas de Campo'}
                </p>
              </div>
              <div className="flex flex-wrap justify-center gap-3">
                {currentUser.role === 'admin' && (
                  <>
                    <button onClick={() => setActiveView('admin-console')} className="bg-white border-2 border-slate-100 text-slate-900 px-8 py-4 rounded-[22px] font-black text-[9px] uppercase flex items-center gap-3 hover:border-emerald-400 transition-all shadow-sm">
                      <Users className="w-5 h-5 text-emerald-600" /> Gerenciar Acessos
                    </button>
                    <button onClick={() => setActiveView('master-table')} className="bg-white border-2 border-slate-100 text-slate-900 px-8 py-4 rounded-[22px] font-black text-[9px] uppercase flex items-center gap-3 hover:border-blue-400 transition-all shadow-sm">
                      <FileText className="w-5 h-5 text-blue-600" /> SKUs Master
                    </button>
                  </>
                )}
                <button onClick={() => setActiveView('reports')} className="bg-white border-2 border-slate-100 text-slate-900 px-8 py-4 rounded-[22px] font-black text-[9px] uppercase flex items-center gap-3 hover:border-indigo-400 transition-all shadow-sm">
                  <BarChart3 className="w-5 h-5 text-indigo-600" /> Indicadores
                </button>
                <button onClick={() => setActiveView('create-list')} className="bg-slate-900 text-white px-10 py-5 rounded-[22px] font-black text-[9px] uppercase flex items-center gap-4 shadow-xl hover:bg-blue-600 transition-all active:scale-95">
                  <Plus className="w-5 h-5" /> Iniciar Lista
                </button>
              </div>
            </div>
            
            <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-3">
              {filteredLists.map(list => (
                <div key={list.id} onClick={() => { setCurrentListId(list.id); setActiveView('list-detail'); }} className="bg-white rounded-[45px] border border-slate-200 p-8 cursor-pointer hover:border-blue-500 hover:shadow-2xl transition-all group flex flex-col relative overflow-hidden">
                  <div className="absolute top-0 right-0 p-8">
                    <span className={`px-4 py-1.5 rounded-full text-[8px] font-black uppercase border shadow-sm ${getStatusColor(list.status)}`}>{getStatusLabel(list.status)}</span>
                  </div>
                  <div className="mt-4">
                    <h3 className="text-2xl font-black text-slate-900 uppercase italic mb-2 group-hover:text-blue-600 tracking-tighter transition-colors">{list.name}</h3>
                    <p className="text-[9px] font-bold text-slate-400 uppercase flex items-center gap-2 mb-8"><MapPin className="w-3.5 h-3.5 text-blue-500"/> {list.establishment} • {list.city}</p>
                    
                    <div className="mb-6 flex items-center gap-2 text-[8px] font-black text-slate-300 uppercase tracking-widest">
                      <Briefcase className="w-3.5 h-3.5" /> Responsável: {list.inspectorName}
                    </div>

                    <div className="pt-6 border-t border-slate-50 flex justify-between items-center text-[10px] font-black text-slate-300 uppercase">
                      <span className="flex items-center gap-2 bg-slate-50 px-4 py-2 rounded-xl text-slate-500"><Box className="w-4 h-4" /> {list.entries.length} SKUs</span>
                      <ChevronRight className="w-5 h-5 group-hover:translate-x-2 transition-transform text-blue-500" />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {activeView === 'list-detail' && currentList && (
          <div className="space-y-8 animate-in fade-in pb-20">
             <div className="bg-white p-10 rounded-[55px] border border-slate-200 shadow-sm relative overflow-hidden">
                <div className="flex justify-between items-center mb-10">
                  <button onClick={() => { setActiveView('home'); setCurrentListId(null); }} className="text-slate-400 font-black text-[9px] uppercase flex items-center gap-3 hover:text-blue-600 transition-all"><ArrowLeft className="w-4 h-4" /> Voltar</button>
                  <div className="flex items-center gap-3">
                    <span className="text-[8px] font-black text-slate-300 uppercase tracking-widest">Responsável:</span>
                    <span className="text-[8px] font-black text-slate-600 uppercase tracking-widest">{currentList.inspectorName}</span>
                  </div>
                </div>
                
                <div className="flex flex-col xl:flex-row justify-between items-start gap-10">
                  <div className="space-y-6">
                    <div className="flex items-center gap-4">
                      <h1 className="text-4xl font-black uppercase italic tracking-tighter leading-none">{currentList.name}</h1>
                      <span className={`px-4 py-1 rounded-full text-[9px] font-black uppercase border shadow-sm ${getStatusColor(currentList.status)}`}>{getStatusLabel(currentList.status)}</span>
                    </div>
                    <div className="flex flex-wrap gap-3">
                      <span className="bg-slate-50 px-5 py-2 rounded-2xl text-[9px] font-black uppercase text-slate-600 border border-slate-100 flex items-center gap-3"><MapPin className="w-4 h-4 text-blue-500"/> {currentList.city}</span>
                      <span className="bg-blue-50 px-5 py-2 rounded-2xl text-[9px] font-black uppercase text-blue-600 border border-blue-100 flex items-center gap-3"><Store className="w-4 h-4"/> {currentList.establishment}</span>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-3 w-full xl:w-auto">
                    {currentList.status === 'executing' && (
                      <button onClick={() => handleSendToIC(currentList)} className="bg-amber-500 text-white px-8 py-4 rounded-[22px] font-black text-[9px] uppercase flex items-center justify-center gap-3 shadow-xl hover:bg-amber-600 transition-all"><Send className="w-5 h-5" /> Enviar para IC</button>
                    )}
                    {currentUser.role === 'admin' && currentList.status === 'waiting_ic' && (
                       <button onClick={() => { setLists(prev => prev.map(l => l.id === currentList.id ? {...l, status: 'approved'} : l)); alert("Lista aprovada."); }} className="bg-emerald-600 text-white px-8 py-4 rounded-[22px] font-black text-[9px] uppercase flex items-center justify-center gap-3 shadow-xl hover:bg-emerald-700 transition-all"><CheckCircle className="w-5 h-5" /> Aprovar Lista</button>
                    )}
                    <div className="flex gap-2">
                        <button onClick={() => exportExcel(currentList)} className="bg-emerald-500 text-white px-6 py-4 rounded-[22px] font-black text-[9px] uppercase flex items-center justify-center gap-3 shadow-lg hover:bg-emerald-600 transition-all"><Download className="w-4 h-4" /> Excel</button>
                        <button onClick={() => exportJson(currentList)} className="bg-indigo-600 text-white px-6 py-4 rounded-[22px] font-black text-[9px] uppercase flex items-center justify-center gap-3 shadow-lg hover:bg-indigo-700 transition-all"><FileJson className="w-4 h-4" /> JSON</button>
                    </div>
                    <button onClick={() => setActiveView('gallery-upload')} className="bg-white border-2 border-slate-200 text-slate-900 px-8 py-4 rounded-[22px] font-black text-[9px] uppercase flex items-center justify-center gap-3 shadow-lg hover:border-blue-500 transition-all"><Upload className="w-5 h-5 text-blue-500" /> Galeria</button>
                    <button onClick={() => setActiveView('scanner')} className="bg-blue-600 text-white px-10 py-4 rounded-[22px] font-black text-[9px] uppercase flex items-center justify-center gap-3 shadow-2xl hover:bg-blue-700 transition-all"><Camera className="w-5 h-5" /> Escanear</button>
                  </div>
                </div>
             </div>

             <div className="grid gap-10">
                {currentList.entries.map(entry => (
                  <div key={entry.id} className="bg-white rounded-[55px] border border-slate-200 overflow-hidden flex flex-col lg:flex-row shadow-sm border-l-[12px] border-l-blue-600">
                    <div className="w-full lg:w-72 bg-slate-50 shrink-0 grid grid-cols-3 lg:grid-cols-1 gap-4 p-8 border-r border-slate-100">
                       {entry.photos.map((p, i) => (
                         <div key={i} className="aspect-square bg-white rounded-2xl overflow-hidden border-2 border-white shadow-md cursor-pointer hover:scale-105 transition-transform" onClick={() => setPreviewImg(p)}>
                            <img src={p} className="w-full h-full object-cover" />
                         </div>
                       ))}
                    </div>
                    <div className="p-10 flex-grow space-y-8">
                      <div className="flex flex-col md:flex-row justify-between items-start gap-6">
                        <div className="space-y-3">
                          <div className="flex items-center gap-3">
                             <span className={`px-4 py-1 rounded-full text-[9px] font-black uppercase tracking-wider ${entry.isNewProspect ? 'bg-blue-600 text-white' : 'bg-slate-200 text-slate-500'}`}>{entry.isNewProspect ? 'PROSPECT NOVO' : 'NA BASE'}</span>
                             {entry.reviewStatus !== 'pending' && (
                               <span className={`px-4 py-1 rounded-full text-[9px] font-black uppercase flex items-center gap-2 border ${entry.reviewStatus === 'approved' ? 'bg-emerald-50 border-emerald-200 text-emerald-600' : 'bg-rose-50 border-rose-200 text-rose-600'}`}>
                                 {entry.reviewStatus === 'approved' ? <CheckCircle className="w-3 h-3"/> : <AlertCircle className="w-3 h-3"/>}
                                 {entry.reviewStatus.toUpperCase()}
                               </span>
                             )}
                          </div>
                          <h3 className="text-2xl font-black uppercase italic tracking-tighter text-slate-900 leading-tight">{entry.data.razaoSocial}</h3>
                        </div>
                        
                        <div className="flex gap-2">
                           <button onClick={() => shareSKU(entry)} className="p-4 bg-blue-50 text-blue-600 rounded-2xl hover:bg-blue-600 hover:text-white transition-all active:scale-90" title="Compartilhar"><Share2 className="w-5 h-5"/></button>
                           <button onClick={() => copyEntryToClipboard(entry)} className="p-4 bg-indigo-50 text-indigo-600 rounded-2xl hover:bg-indigo-600 hover:text-white transition-all active:scale-90" title="Copiar JSON"><Copy className="w-5 h-5"/></button>
                           {currentUser.role === 'admin' && entry.reviewStatus === 'pending' && (
                             <>
                               <button onClick={() => handleReviewItem(currentList.id, entry.id, 'approved')} className="p-4 bg-emerald-50 text-emerald-600 rounded-2xl hover:bg-emerald-600 hover:text-white transition-all shadow-sm active:scale-90" title="Aprovar Item"><CheckCircle className="w-5 h-5"/></button>
                               <button onClick={() => handleReviewItem(currentList.id, entry.id, 'rejected')} className="p-4 bg-rose-50 text-rose-600 rounded-2xl hover:bg-rose-600 hover:text-white transition-all shadow-sm active:scale-90" title="Reprovar Item"><AlertCircle className="w-5 h-5"/></button>
                             </>
                           )}
                           <button onClick={() => setEditingEntry({listId: currentList.id, entry})} className="p-4 bg-slate-50 text-slate-400 rounded-2xl hover:bg-slate-900 hover:text-white transition-all active:scale-90"><Edit2 className="w-5 h-5"/></button>
                           <button onClick={() => deleteEntry(currentList.id, entry.id)} className="p-4 bg-rose-50 text-rose-400 rounded-2xl hover:bg-rose-600 hover:text-white transition-all active:scale-90"><Trash2 className="w-5 h-5"/></button>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6 pt-6 border-t border-slate-100">
                         <div className="space-y-4">
                            <h4 className="text-[9px] font-black text-blue-600 uppercase tracking-[0.4em] flex items-center gap-2"><Tag className="w-3 h-3" /> Identificação</h4>
                            <div className="grid gap-3 bg-blue-50/20 p-5 rounded-[25px] border border-blue-100/50 text-[10px]">
                               <div><p className="text-[7px] font-black text-slate-400 uppercase">Razão Social</p><p className="font-black uppercase">{entry.data.razaoSocial}</p></div>
                               <div><p className="text-[7px] font-black text-slate-400 uppercase">CNPJ</p><p className="font-black">{entry.data.cnpj.join(', ')}</p></div>
                               <div><p className="text-[7px] font-black text-slate-400 uppercase">Marca / SKU</p><p className="font-black uppercase">{entry.data.marca} - {entry.data.descricaoProduto}</p></div>
                               <div><p className="text-[7px] font-black text-slate-400 uppercase">Conteúdo</p><p className="font-black">{entry.data.conteudo}</p></div>
                            </div>
                         </div>
                         <div className="space-y-4">
                            <h4 className="text-[9px] font-black text-indigo-600 uppercase tracking-[0.4em] flex items-center gap-2"><MapPin className="w-3 h-3" /> Logística</h4>
                            <div className="grid gap-3 bg-indigo-50/20 p-5 rounded-[25px] border border-indigo-100/50 text-[10px]">
                               <div><p className="text-[7px] font-black text-slate-400 uppercase">Endereço</p><p className="font-black uppercase">{entry.data.endereco}</p></div>
                               <div><p className="text-[7px] font-black text-slate-400 uppercase">CEP</p><p className="font-black">{entry.data.cep}</p></div>
                               <div><p className="text-[7px] font-black text-slate-400 uppercase">Telefone</p><p className="font-black">{entry.data.telefone}</p></div>
                               <div><p className="text-[7px] font-black text-slate-400 uppercase">Site</p><p className="font-black text-indigo-600 lowercase break-all">{entry.data.site}</p></div>
                            </div>
                         </div>
                         <div className="space-y-4">
                            <h4 className="text-[9px] font-black text-emerald-600 uppercase tracking-[0.4em] flex items-center gap-2"><Box className="w-3 h-3" /> Técnica</h4>
                            <div className="grid gap-2 bg-emerald-50/20 p-5 rounded-[25px] border border-emerald-100/50 text-[10px]">
                               <div><p className="text-[7px] font-black text-slate-400 uppercase">Fabricante</p><p className="font-black uppercase">{entry.data.fabricanteEmbalagem}</p></div>
                               <div><p className="text-[7px] font-black text-slate-400 uppercase">Tecnologia (Moldagem)</p><p className="font-black uppercase">{entry.data.moldagem}</p></div>
                               <div><p className="text-[7px] font-black text-slate-400 uppercase">Formato</p><p className="font-black uppercase">{entry.data.formatoEmbalagem}</p></div>
                               <div><p className="text-[7px] font-black text-slate-400 uppercase">Tipo / Modelo</p><p className="font-black uppercase">{entry.data.tipoEmbalagem} | {entry.data.modeloEmbalagem}</p></div>
                            </div>
                         </div>
                      </div>
                    </div>
                  </div>
                ))}
             </div>
          </div>
        )}

        {activeView === 'master-table' && currentUser?.role === 'admin' && (
          <div className="space-y-10 animate-in fade-in pb-20">
             <div className="flex justify-between items-center">
                <button onClick={() => setActiveView('home')} className="text-slate-400 font-black text-[9px] uppercase flex items-center gap-3"><ArrowLeft className="w-4 h-4" /> Voltar</button>
                <div className="flex gap-3">
                    <button onClick={() => {
                       const all = lists.flatMap(l => l.entries.map(e => ({
                         'RAZÃO SOCIAL': e.data.razaoSocial,
                         'CNPJ': e.data.cnpj.join(', '),
                         'MARCA': e.data.marca,
                         'DESCRIÇÃO (SKU)': e.data.descricaoProduto,
                         'CONTEÚDO': e.data.conteudo,
                         'ENDEREÇO': e.data.endereco,
                         'CEP': e.data.cep,
                         'TELEFONE': e.data.telefone,
                         'SITE': e.data.site,
                         'FABRICANTE EMBALAGEM': e.data.fabricanteEmbalagem,
                         'TECNOLOGIA (MOLDAGEM)': e.data.moldagem,
                         'FORMATO': e.data.formatoEmbalagem,
                         'TIPO': e.data.tipoEmbalagem,
                         'MODELO': e.data.modeloEmbalagem,
                         'LISTA': l.name,
                         'PDV': l.establishment,
                         'CIDADE': l.city,
                         'RESPONSÁVEL': l.inspectorName,
                         'DATA': e.checkedAt,
                         'STATUS IC': e.reviewStatus.toUpperCase(),
                         'PROSPECT NOVO': e.isNewProspect ? 'SIM' : 'NÃO'
                       })));
                       const ws = XLSX.utils.json_to_sheet(all);
                       const wb = XLSX.utils.book_new();
                       XLSX.utils.book_append_sheet(wb, ws, "MasterData");
                       XLSX.writeFile(wb, "PackScan_MasterTable.xlsx");
                    }} className="bg-emerald-600 text-white px-8 py-4 rounded-2xl font-black text-[9px] uppercase shadow-lg flex items-center gap-3"><Download className="w-4 h-4" /> Exportar Excel</button>
                    
                    <button onClick={() => {
                        const allData = lists.flatMap(l => l.entries);
                        const dataStr = JSON.stringify(allData, null, 2);
                        const blob = new Blob([dataStr], { type: 'application/json' });
                        const url = URL.createObjectURL(blob);
                        const link = document.createElement('a');
                        link.href = url;
                        link.download = "PackScan_Master_All_SKUs.json";
                        document.body.appendChild(link);
                        link.click();
                        document.body.removeChild(link);
                    }} className="bg-indigo-600 text-white px-8 py-4 rounded-2xl font-black text-[9px] uppercase shadow-lg flex items-center gap-3"><FileJson className="w-4 h-4" /> Exportar JSON</button>
                </div>
             </div>

             <div className="bg-white rounded-[50px] border border-slate-200 overflow-hidden shadow-sm">
                <div className="overflow-x-auto">
                   <table className="w-full text-left">
                      <thead>
                         <tr className="bg-slate-50 border-b border-slate-100">
                            <th className="p-6 text-[8px] font-black uppercase text-slate-400 tracking-widest whitespace-nowrap">Empresa</th>
                            <th className="p-6 text-[8px] font-black uppercase text-slate-400 tracking-widest whitespace-nowrap">CNPJ</th>
                            <th className="p-6 text-[8px] font-black uppercase text-slate-400 tracking-widest whitespace-nowrap">Marca / SKU</th>
                            <th className="p-6 text-[8px] font-black uppercase text-slate-400 tracking-widest whitespace-nowrap">Fabricante Embalagem</th>
                            <th className="p-6 text-[8px] font-black uppercase text-slate-400 tracking-widest whitespace-nowrap">Tecnologia</th>
                            <th className="p-6 text-[8px] font-black uppercase text-slate-400 tracking-widest whitespace-nowrap">Lista / Resp.</th>
                            <th className="p-6 text-[8px] font-black uppercase text-slate-400 tracking-widest text-right whitespace-nowrap">Status</th>
                         </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-50">
                        {lists.flatMap(l => l.entries.map(e => (
                          <tr key={e.id} className="hover:bg-slate-50/50 transition-colors">
                            <td className="p-6 text-[10px] font-black uppercase text-blue-600 whitespace-nowrap">{e.data.razaoSocial}</td>
                            <td className="p-6 text-[9px] font-bold text-slate-500">{e.data.cnpj[0]}</td>
                            <td className="p-6">
                               <p className="text-[10px] font-black uppercase text-slate-900">{e.data.marca}</p>
                               <p className="text-[8px] font-bold text-slate-400 uppercase">{e.data.descricaoProduto}</p>
                            </td>
                            <td className="p-6 text-[9px] font-black uppercase text-emerald-700">{e.data.fabricanteEmbalagem}</td>
                            <td className="p-6 text-[9px] font-bold text-slate-600 uppercase">{e.data.moldagem} | {e.data.tipoEmbalagem}</td>
                            <td className="p-6">
                               <p className="text-[9px] font-black uppercase text-slate-900 leading-tight">{l.name}</p>
                               <p className="text-[8px] font-bold text-slate-400 uppercase">{l.inspectorName}</p>
                            </td>
                            <td className="p-6 text-right">
                               <span className={`px-3 py-1 rounded-lg text-[8px] font-black uppercase border ${e.reviewStatus === 'approved' ? 'bg-emerald-50 text-emerald-600 border-emerald-100' : e.reviewStatus === 'rejected' ? 'bg-rose-50 text-rose-600 border-rose-100' : 'bg-slate-50 text-slate-400 border-slate-100'}`}>
                                 {e.reviewStatus}
                               </span>
                            </td>
                          </tr>
                        )))}
                      </tbody>
                   </table>
                </div>
             </div>
          </div>
        )}

        {activeView === 'admin-console' && currentUser?.role === 'admin' && (
          <div className="max-w-4xl mx-auto space-y-10 animate-in fade-in pb-20">
             <div className="flex items-center justify-between">
                <button onClick={() => setActiveView('home')} className="text-slate-400 font-black text-[9px] uppercase flex items-center gap-3"><ArrowLeft className="w-4 h-4" /> Voltar</button>
                <h1 className="text-3xl font-black uppercase italic tracking-tighter">Gerenciar Acessos</h1>
             </div>
             
             <div className="grid gap-6">
                {systemUsers.map(user => (
                  <div key={user.id} className="bg-white p-8 rounded-[35px] border border-slate-200 shadow-sm flex items-center justify-between group hover:border-blue-500 transition-all">
                    <div className="flex items-center gap-6">
                      <div className="bg-slate-100 w-16 h-16 rounded-2xl flex items-center justify-center text-slate-400 group-hover:bg-blue-600 group-hover:text-white transition-all"><UserCircle2 className="w-8 h-8" /></div>
                      <div>
                        <h3 className="text-lg font-black uppercase italic tracking-tighter text-slate-900">{user.name}</h3>
                        <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">{user.email}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-6">
                      <div className="text-right">
                         <p className="text-[8px] font-black text-slate-400 uppercase mb-2 tracking-widest">Nível de Acesso</p>
                         <select 
                            value={user.role} 
                            onChange={(e) => updateUserRole(user.id, e.target.value as 'admin' | 'auditor')}
                            className="bg-slate-50 border border-slate-200 px-4 py-2 rounded-xl text-[10px] font-black uppercase outline-none focus:border-blue-500 cursor-pointer"
                          >
                            <option value="auditor">Responsável (Campo)</option>
                            <option value="admin">Administrador (IC)</option>
                         </select>
                      </div>
                      <button onClick={() => deleteUser(user.id)} className="p-4 bg-rose-50 text-rose-400 rounded-2xl hover:bg-rose-600 hover:text-white transition-all active:scale-90"><Trash2 className="w-5 h-5"/></button>
                    </div>
                  </div>
                ))}
             </div>
          </div>
        )}

        {activeView === 'reports' && (
          <div className="space-y-16 animate-in fade-in pb-20">
             <div className="flex flex-col md:flex-row justify-between items-center gap-10 px-4">
                <div>
                   <button onClick={() => setActiveView('home')} className="flex items-center gap-3 text-slate-400 font-black text-[9px] uppercase mb-6 hover:text-blue-600 transition-all"><ArrowLeft className="w-4 h-4" /> Voltar</button>
                   <h1 className="text-5xl font-black uppercase italic tracking-tighter leading-none">Intelligence Hub</h1>
                   <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mt-4">Painel Consolidado de Leituras</p>
                </div>
             </div>

             <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-6">
                <div className="bg-white p-10 rounded-[45px] border border-slate-200 shadow-sm text-center space-y-4">
                   <p className="text-5xl font-black text-slate-900 tracking-tighter leading-none">{stats.totalEntries}</p>
                   <p className="text-[9px] font-black text-slate-400 uppercase tracking-[0.3em]">SKUS TOTAL</p>
                </div>
                <div className="bg-white p-10 rounded-[45px] border border-slate-200 shadow-sm text-center space-y-4">
                   <p className="text-5xl font-black text-slate-900 tracking-tighter leading-none">{stats.citiesCount}</p>
                   <p className="text-[9px] font-black text-slate-400 uppercase tracking-[0.3em]">CIDADES</p>
                </div>
                <div className="bg-white p-10 rounded-[45px] border border-slate-200 shadow-sm text-center space-y-4 border-b-4 border-b-indigo-500">
                   <p className="text-5xl font-black text-indigo-600 tracking-tighter leading-none">{stats.establishmentsCount}</p>
                   <p className="text-[9px] font-black text-slate-400 uppercase tracking-[0.3em]">PDVs ATIVOS</p>
                </div>
                <div className="bg-blue-600 p-10 rounded-[45px] shadow-2xl text-center space-y-4 text-white">
                   <p className="text-5xl font-black tracking-tighter leading-none">{stats.newProspects}</p>
                   <p className="text-[9px] font-black uppercase tracking-[0.3em] opacity-70">NOVOS PROSPECTS</p>
                </div>
                <div className="bg-emerald-500 p-10 rounded-[45px] shadow-2xl text-center space-y-4 text-white">
                   <p className="text-5xl font-black tracking-tighter leading-none">{stats.approvedCount}</p>
                   <p className="text-[9px] font-black uppercase tracking-[0.3em] opacity-70">VALIDADOS IC</p>
                </div>
             </div>

             <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-4 gap-10">
                <div className="bg-white p-10 rounded-[55px] border border-slate-200 shadow-sm space-y-8">
                   <div className="flex items-center gap-4 border-b border-slate-50 pb-6">
                      <MapPinned className="w-8 h-8 text-blue-600" />
                      <h3 className="text-xl font-black uppercase italic tracking-tighter">Por Cidade</h3>
                   </div>
                   <div className="space-y-4 max-h-[350px] overflow-y-auto pr-4 custom-scrollbar">
                      {stats.cityBreakdown.map((item, idx) => (
                         <div key={idx} className="flex justify-between items-center bg-slate-50 p-6 rounded-[22px]">
                            <span className="text-[10px] font-black uppercase text-slate-600">{item.name}</span>
                            <span className="bg-blue-600 text-white px-4 py-1 rounded-full text-[9px] font-black">{item.count}</span>
                         </div>
                      ))}
                   </div>
                </div>

                <div className="bg-white p-10 rounded-[55px] border border-slate-200 shadow-sm space-y-8">
                   <div className="flex items-center gap-4 border-b border-slate-50 pb-6">
                      <Store className="w-8 h-8 text-indigo-600" />
                      <h3 className="text-xl font-black uppercase italic tracking-tighter">Top PDVs</h3>
                   </div>
                   <div className="space-y-4 max-h-[350px] overflow-y-auto pr-4 custom-scrollbar">
                      {stats.establishmentBreakdown.map((item, idx) => (
                         <div key={idx} className="flex justify-between items-center bg-slate-50 p-6 rounded-[22px]">
                            <span className="text-[10px] font-black uppercase text-slate-600 truncate mr-4">{item.name}</span>
                            <span className="bg-indigo-600 text-white px-4 py-1 rounded-full text-[9px] font-black">{item.count}</span>
                         </div>
                      ))}
                   </div>
                </div>

                <div className="bg-white p-10 rounded-[55px] border border-slate-200 shadow-sm space-y-8">
                   <div className="flex items-center gap-4 border-b border-slate-50 pb-6">
                      <Layers className="w-8 h-8 text-amber-600" />
                      <h3 className="text-xl font-black uppercase italic tracking-tighter">Tecnologia</h3>
                   </div>
                   <div className="space-y-4">
                      {stats.moldingDistribution.map((item, idx) => (
                         <div key={idx} className="flex justify-between items-center bg-amber-50 p-6 rounded-[22px]">
                            <span className="text-[10px] font-black uppercase text-amber-900">{item.type}</span>
                            <span className="bg-amber-600 text-white px-4 py-1 rounded-full text-[9px] font-black">{item.count}</span>
                         </div>
                      ))}
                   </div>
                </div>

                <div className="bg-white p-10 rounded-[55px] border border-slate-200 shadow-sm space-y-8">
                   <div className="flex items-center gap-4 border-b border-slate-50 pb-6">
                      <PieChart className="w-8 h-8 text-emerald-600" />
                      <h3 className="text-xl font-black uppercase italic tracking-tighter">Tipo de Produto</h3>
                   </div>
                   <div className="space-y-4">
                      {stats.typeDistribution.map((item, idx) => (
                         <div key={idx} className="flex justify-between items-center bg-emerald-50 p-6 rounded-[22px]">
                            <span className="text-[10px] font-black uppercase text-emerald-900">{item.type}</span>
                            <span className="bg-emerald-600 text-white px-4 py-1 rounded-full text-[9px] font-black">{item.count}</span>
                         </div>
                      ))}
                   </div>
                </div>
             </div>
          </div>
        )}

        {activeView === 'create-list' && (
          <div className="max-w-xl mx-auto animate-in slide-in-from-bottom-10 px-4">
             <button onClick={() => setActiveView('home')} className="flex items-center gap-3 text-slate-400 font-black text-[9px] uppercase mb-10 hover:text-blue-600 transition-all"><ArrowLeft className="w-4 h-4" /> Voltar</button>
             <div className="bg-white p-16 rounded-[60px] shadow-2xl border border-slate-100 space-y-12">
                <div className="text-center space-y-4">
                   <h1 className="text-4xl font-black uppercase italic tracking-tighter">Iniciar Lista</h1>
                   <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest leading-relaxed px-8">Identifique o estabelecimento corretamente para cruzamento com base CRM.</p>
                </div>
                <form onSubmit={handleCreateList} className="space-y-8">
                  <div className="space-y-3"><label className="text-[9px] font-black uppercase text-slate-400 ml-6">Nome da Lista</label><input required value={listForm.name} onChange={e => setListForm({...listForm, name: e.target.value})} placeholder="EX: LISTA LESTE 05" className="w-full bg-slate-50 border-2 border-slate-100 p-7 rounded-[30px] font-bold uppercase text-xs outline-none focus:border-blue-500 shadow-sm transition-all"/></div>
                  <div className="space-y-3"><label className="text-[9px] font-black uppercase text-slate-400 ml-6">PDV / Estabelecimento</label><input required value={listForm.establishment} onChange={e => setListForm({...listForm, establishment: e.target.value})} placeholder="EX: ASSAÍ ATACADISTA" className="w-full bg-slate-50 border-2 border-slate-100 p-7 rounded-[30px] font-bold uppercase text-xs outline-none focus:border-blue-500 shadow-sm transition-all"/></div>
                  <div className="space-y-3"><label className="text-[9px] font-black uppercase text-slate-400 ml-6">Cidade Principal</label><input required value={listForm.city} onChange={e => setListForm({...listForm, city: e.target.value})} placeholder="EX: SALVADOR" className="w-full bg-slate-50 border-2 border-slate-100 p-7 rounded-[30px] font-bold uppercase text-xs outline-none focus:border-blue-500 shadow-sm transition-all"/></div>
                  <button type="submit" className="w-full bg-blue-600 text-white py-8 rounded-[35px] font-black uppercase text-[10px] tracking-widest shadow-xl active:scale-95 flex items-center justify-center gap-4 hover:bg-blue-700 mt-6 transition-all"><CheckCircle2 className="w-5 h-5" /> Abrir Protocolo</button>
                </form>
             </div>
          </div>
        )}

        {activeView === 'settings' && (
          <div className="max-w-4xl mx-auto animate-in slide-in-from-bottom-10">
            <button onClick={() => setActiveView('home')} className="flex items-center gap-3 text-slate-400 font-black text-[9px] uppercase mb-10 hover:text-blue-600 transition-all"><ArrowLeft className="w-4 h-4" /> Voltar</button>
            <div className="bg-white p-14 rounded-[65px] shadow-2xl border border-slate-100 space-y-16">
              <div className="flex items-center gap-8"><ShieldCheck className="w-14 h-14 text-blue-600"/><h1 className="text-4xl font-black uppercase italic tracking-tighter">Gestão e Configurações</h1></div>
              <div className="space-y-10">
                <div className="space-y-4">
                  <label className="text-[10px] font-black uppercase text-slate-900 tracking-widest ml-6 flex items-center gap-3"><Mail className="w-4 h-4 text-blue-500"/> E-mail da Inteligência Comercial (Destinatário)</label>
                  <input value={icEmail} onChange={e => setIcEmail(e.target.value)} placeholder="ic@empresa.com" className="w-full bg-slate-50 border-2 border-slate-100 p-7 rounded-[30px] font-bold text-xs outline-none focus:border-blue-500 shadow-inner transition-all"/>
                  <p className="text-[8px] font-bold text-slate-400 uppercase ml-6">Este e-mail receberá as notificações de novas listas segmentadas pelo campo.</p>
                </div>
                {currentUser?.role === 'admin' && (
                  <div className="space-y-4">
                    <label className="text-[10px] font-black uppercase text-slate-900 tracking-widest ml-6 flex items-center gap-3"><Building className="w-4 h-4 text-blue-500"/> Cruzamento CRM — CNPJs Base (8 Dígitos)</label>
                    <textarea value={baseInput} onChange={e => setBaseInput(e.target.value)} className="w-full bg-slate-50 border-2 border-slate-100 p-8 rounded-[45px] font-mono text-xs h-72 outline-none focus:border-blue-500 shadow-inner leading-relaxed" placeholder="01234567&#10;89012345..."/>
                  </div>
                )}
              </div>
              <button onClick={() => {
                const cleanBase = baseInput.split('\n').map(l => l.trim()).filter(Boolean);
                setInternalBase(cleanBase);
                localStorage.setItem('packscan_v1_base', JSON.stringify(cleanBase));
                localStorage.setItem('packscan_ic_email', icEmail);
                alert("Configurações sincronizadas!");
                setActiveView('home');
              }} className="w-full bg-slate-900 text-white py-8 rounded-[35px] font-black uppercase text-[10px] tracking-widest shadow-2xl flex items-center justify-center gap-6 hover:bg-blue-600 transition-all"><Save className="w-7 h-7" /> Salvar Configurações</button>
            </div>
          </div>
        )}

        <div className="pb-60">
          {activeView === 'scanner' && <SmartScanner onAllCaptured={processPhotos} onCancel={() => setActiveView('list-detail')} />}
          {activeView === 'gallery-upload' && <ManualUpload onComplete={processPhotos} onCancel={() => setActiveView('list-detail')} />}
        </div>
      </main>

      <footer className="fixed bottom-0 inset-x-0 bg-white/95 backdrop-blur-2xl border-t border-slate-200 py-6 px-10 z-[400] shadow-2xl">
        <div className="max-w-md mx-auto flex justify-between items-center relative">
          <button onClick={() => { setActiveView('home'); setCurrentListId(null); }} className={`flex flex-col items-center gap-2 transition-all ${activeView === 'home' || activeView === 'list-detail' ? 'text-blue-600 scale-110' : 'text-slate-300'}`}><LayoutList className="w-7 h-7" /><span className="text-[9px] font-black uppercase tracking-widest">Listas</span></button>
          
          <button 
            type="button" 
            onClick={() => { if(currentListId) setActiveView('scanner'); else setActiveView('create-list'); }} 
            className="bg-blue-600 text-white w-20 h-20 rounded-[30px] flex items-center justify-center -mt-16 border-[8px] border-slate-50 shadow-2xl active:scale-90 hover:bg-blue-700"
          >
            <Plus className="w-10 h-10" />
          </button>
          
          <div className="flex gap-10">
            <button onClick={() => setActiveView('reports')} className={`flex flex-col items-center gap-2 transition-all ${activeView === 'reports' ? 'text-indigo-600 scale-110' : 'text-slate-300'}`}><BarChart3 className="w-7 h-7" /><span className="text-[9px] font-black uppercase tracking-widest">BI Hub</span></button>
            {currentUser?.role === 'admin' && (
              <button onClick={() => setActiveView('admin-console')} className={`flex flex-col items-center gap-2 transition-all ${activeView === 'admin-console' ? 'text-emerald-600 scale-110' : 'text-slate-300'}`}><Users className="w-7 h-7" /><span className="text-[9px] font-black uppercase tracking-widest">Gestão</span></button>
            )}
          </div>
        </div>
      </footer>

      {editingEntry && (
        <div className="fixed inset-0 z-[1100] bg-slate-900/98 backdrop-blur-xl flex items-center justify-center p-4 lg:p-10 animate-in fade-in">
          <div className="bg-white w-full max-w-6xl rounded-[60px] shadow-2xl flex flex-col max-h-[94vh] border-t-[14px] border-blue-600 overflow-hidden">
            <div className="p-8 border-b flex justify-between items-center shrink-0">
               <div><h2 className="text-2xl font-black uppercase italic tracking-tighter leading-none">Validação Técnica</h2><p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mt-2">Revisão completa das 14 colunas</p></div>
               <button onClick={() => setEditingEntry(null)} className="p-4 bg-slate-50 rounded-2xl hover:bg-slate-100 transition-all"><X className="w-6 h-6 text-slate-400"/></button>
            </div>
            <form onSubmit={(e) => {
              e.preventDefault();
              setLists(prev => prev.map(l => l.id === editingEntry.listId ? { ...l, entries: l.entries.map(ent => ent.id === editingEntry.entry.id ? editingEntry.entry : ent) } : l));
              setEditingEntry(null);
            }} className="p-10 overflow-y-auto space-y-10 custom-scrollbar">
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-8">
                 <div className="space-y-5 bg-slate-50/50 p-6 rounded-[30px] border border-slate-100">
                    <h4 className="text-[10px] font-black text-blue-600 uppercase tracking-widest mb-4">Identificação</h4>
                    <div className="space-y-1.5"><label className="text-[8px] font-black uppercase text-slate-400 ml-4">Razão Social</label><input required value={editingEntry.entry.data.razaoSocial} onChange={e => setEditingEntry({...editingEntry, entry: {...editingEntry.entry, data: {...editingEntry.entry.data, razaoSocial: e.target.value}}})} className="w-full bg-white border-2 border-slate-100 p-4 rounded-[20px] font-bold uppercase text-xs focus:border-blue-500 outline-none"/></div>
                    <div className="space-y-1.5"><label className="text-[8px] font-black uppercase text-slate-400 ml-4">CNPJ</label><input required value={editingEntry.entry.data.cnpj.join(', ')} onChange={e => setEditingEntry({...editingEntry, entry: {...editingEntry.entry, data: {...editingEntry.entry.data, cnpj: e.target.value.split(',').map(c => c.trim())}}})} className="w-full bg-white border-2 border-slate-100 p-4 rounded-[20px] font-bold text-xs focus:border-blue-500 outline-none"/></div>
                    <div className="space-y-1.5"><label className="text-[8px] font-black uppercase text-slate-400 ml-4">Marca</label><input value={editingEntry.entry.data.marca} onChange={e => setEditingEntry({...editingEntry, entry: {...editingEntry.entry, data: {...editingEntry.entry.data, marca: e.target.value}}})} className="w-full bg-white border-2 border-slate-100 p-4 rounded-[20px] font-bold uppercase text-xs focus:border-blue-500 outline-none"/></div>
                    <div className="space-y-1.5"><label className="text-[8px] font-black uppercase text-slate-400 ml-4">Descrição Produto</label><input value={editingEntry.entry.data.descricaoProduto} onChange={e => setEditingEntry({...editingEntry, entry: {...editingEntry.entry, data: {...editingEntry.entry.data, descricaoProduto: e.target.value}}})} className="w-full bg-white border-2 border-slate-100 p-4 rounded-[20px] font-bold uppercase text-xs focus:border-blue-500 outline-none"/></div>
                    <div className="space-y-1.5"><label className="text-[8px] font-black uppercase text-slate-400 ml-4">Conteúdo</label><input value={editingEntry.entry.data.conteudo} onChange={e => setEditingEntry({...editingEntry, entry: {...editingEntry.entry, data: {...editingEntry.entry.data, conteudo: e.target.value}}})} className="w-full bg-white border-2 border-slate-100 p-4 rounded-[20px] font-bold uppercase text-xs focus:border-blue-500 outline-none"/></div>
                 </div>
                 <div className="space-y-5 bg-slate-50/50 p-6 rounded-[30px] border border-slate-100">
                    <h4 className="text-[10px] font-black text-indigo-600 uppercase tracking-widest mb-4">Logística</h4>
                    <div className="space-y-1.5"><label className="text-[8px] font-black uppercase text-slate-400 ml-4">Endereço</label><input value={editingEntry.entry.data.endereco} onChange={e => setEditingEntry({...editingEntry, entry: {...editingEntry.entry, data: {...editingEntry.entry.data, endereco: e.target.value}}})} className="w-full bg-white border-2 border-slate-100 p-4 rounded-[20px] font-bold uppercase text-xs focus:border-blue-500 outline-none"/></div>
                    <div className="space-y-1.5"><label className="text-[8px] font-black uppercase text-slate-400 ml-4">CEP</label><input value={editingEntry.entry.data.cep} onChange={e => setEditingEntry({...editingEntry, entry: {...editingEntry.entry, data: {...editingEntry.entry.data, cep: e.target.value}}})} className="w-full bg-white border-2 border-slate-100 p-4 rounded-[20px] font-bold text-xs focus:border-blue-500 outline-none"/></div>
                    <div className="space-y-1.5"><label className="text-[8px] font-black uppercase text-slate-400 ml-4">Telefone</label><input value={editingEntry.entry.data.telefone} onChange={e => setEditingEntry({...editingEntry, entry: {...editingEntry.entry, data: {...editingEntry.entry.data, telefone: e.target.value}}})} className="w-full bg-white border-2 border-slate-100 p-4 rounded-[20px] font-bold text-xs focus:border-blue-500 outline-none"/></div>
                    <div className="space-y-1.5"><label className="text-[8px] font-black uppercase text-slate-400 ml-4">Site</label><input value={editingEntry.entry.data.site} onChange={e => setEditingEntry({...editingEntry, entry: {...editingEntry.entry, data: {...editingEntry.entry.data, site: e.target.value}}})} className="w-full bg-white border-2 border-slate-100 p-4 rounded-[20px] font-bold lowercase text-xs focus:border-blue-500 outline-none"/></div>
                 </div>
                 <div className="space-y-5 bg-slate-50/50 p-6 rounded-[30px] border border-slate-100">
                    <h4 className="text-[10px] font-black text-emerald-600 uppercase tracking-widest mb-4">Atributos</h4>
                    <div className="space-y-1.5"><label className="text-[8px] font-black uppercase text-slate-400 ml-4">Fabricante Embalagem</label><input value={editingEntry.entry.data.fabricanteEmbalagem} onChange={e => setEditingEntry({...editingEntry, entry: {...editingEntry.entry, data: {...editingEntry.entry.data, fabricanteEmbalagem: e.target.value}}})} className="w-full bg-white border-2 border-slate-100 p-4 rounded-[20px] font-bold uppercase text-xs focus:border-blue-500 outline-none"/></div>
                    <div className="space-y-1.5"><label className="text-[8px] font-black uppercase text-slate-400 ml-4">Tecnologia (Moldagem)</label><input value={editingEntry.entry.data.moldagem} onChange={e => setEditingEntry({...editingEntry, entry: {...editingEntry.entry, data: {...editingEntry.entry.data, moldagem: e.target.value}}})} className="w-full bg-white border-2 border-slate-100 p-4 rounded-[20px] font-bold uppercase text-xs focus:border-blue-500 outline-none"/></div>
                    <div className="space-y-1.5"><label className="text-[8px] font-black uppercase text-slate-400 ml-4">Formato</label><input value={editingEntry.entry.data.formatoEmbalagem} onChange={e => setEditingEntry({...editingEntry, entry: {...editingEntry.entry, data: {...editingEntry.entry.data, formatoEmbalagem: e.target.value}}})} className="w-full bg-white border-2 border-slate-100 p-4 rounded-[20px] font-bold uppercase text-xs focus:border-blue-500 outline-none"/></div>
                    <div className="space-y-1.5"><label className="text-[8px] font-black uppercase text-slate-400 ml-4">Tipo</label><input value={editingEntry.entry.data.tipoEmbalagem} onChange={e => setEditingEntry({...editingEntry, entry: {...editingEntry.entry, data: {...editingEntry.entry.data, tipoEmbalagem: e.target.value}}})} className="w-full bg-white border-2 border-slate-100 p-4 rounded-[20px] font-bold uppercase text-xs focus:border-blue-500 outline-none"/></div>
                    <div className="space-y-1.5"><label className="text-[8px] font-black uppercase text-slate-400 ml-4">Modelo</label><input value={editingEntry.entry.data.modeloEmbalagem} onChange={e => setEditingEntry({...editingEntry, entry: {...editingEntry.entry, data: {...editingEntry.entry.data, modeloEmbalagem: e.target.value}}})} className="w-full bg-white border-2 border-slate-100 p-4 rounded-[20px] font-bold uppercase text-xs focus:border-blue-500 outline-none"/></div>
                 </div>
              </div>
              <div className="pt-6 pb-10 flex gap-4">
                <button type="submit" className="w-full bg-blue-600 text-white py-8 rounded-[35px] font-black uppercase text-[11px] shadow-2xl active:scale-95 transition-all flex items-center justify-center gap-5 hover:bg-blue-700">
                  <Save className="w-6 h-6" /> Salvar Alterações
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {previewImg && (
        <div className="fixed inset-0 z-[1200] bg-black/98 flex items-center justify-center p-6 animate-in fade-in" onClick={() => setPreviewImg(null)}>
          <img src={previewImg} className="max-w-full max-h-full object-contain rounded-[45px] shadow-2xl border-2 border-white/10" />
        </div>
      )}
    </div>
  );
};

export default App;
