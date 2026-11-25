'use client';
import { cloneElement, isValidElement, useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import { PanelLeftClose, Plus, Layers, LayoutGrid, ChevronsUpDown, Menu, Languages, LogIn, LogOut, Settings2, UserPlus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { browserSupabase } from '@/lib/supabase/browser';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Sidebar, SidebarContent, SidebarFooter, SidebarHeader, SidebarMenu, SidebarMenuButton, SidebarMenuItem, SidebarProvider, SidebarTrigger, useSidebar } from '@/components/ui/sidebar';
import EmailPasswordAuthDialog from '../auth/EmailPasswordAuthDialog';
import SettingsPage from './SettingsPage';
import styles from './WorkspaceShell.module.css';

function Icon({name}) {
  const Component = {panel:PanelLeftClose,new:Plus,materials:Layers,spaces:LayoutGrid}[name];
  return <Component size={18} strokeWidth={1.75} aria-hidden="true"/>;
}

export default function WorkspaceShell(props) {
  return <SidebarProvider
    defaultOpen={props.contentLayout !== 'exhibition' && !props.exhibitionMode}
    className={`${styles.shell} ${props.exhibitionMode ? styles.galleryShell : ''}`}
    style={{'--sidebar-width':'256px','--sidebar-width-icon':props.exhibitionMode ? '72px' : '56px',backgroundImage:props.stageBackground}}
  >
    <WorkspaceShellContent {...props}/>
  </SidebarProvider>;
}

function WorkspaceShellContent({children,exhibitionMode = false,hideNavigation = false,headingClassName,locked = false,isLocked,contentLayout = 'default',materialPanel,spacePanel,panelView = null,onPanelViewChange,onCloseMaterials,spaces = [],spacesError = false,activeSpaceId,activeView = 'create',onNewSpace,onOpenMaterials,onRetrySpaces,onOpenSpace,onShowHistory,onLogout,onConnectionManagement,historyReady = true}) {
  const {open:expanded,setOpen:setExpanded,isMobile,setOpenMobile:setMobileOpen} = useSidebar();
  const panelSidebarState = useRef(null);
  const [retryingSpaces,setRetryingSpaces] = useState(false);
  const [authDialogOpen,setAuthDialogOpen] = useState(false);
  const [authDialogMode,setAuthDialogMode] = useState('sign-in');
  const [authDialogSession,setAuthDialogSession] = useState(0);
  const [settingsOpen,setSettingsOpen] = useState(false);
  const [settingsFocus,setSettingsFocus] = useState('');
  const [accountMenuOpen,setAccountMenuOpen] = useState(false);
  const [loggingOut,setLoggingOut] = useState(false);
  const [logoutError,setLogoutError] = useState('');
  const [user,setUser] = useState(null);
  const t = useTranslations('workspace');
  const tAccount = useTranslations('accountMenu');
  const activePage = activeView === 'history' || activeView === 'explore' ? 'spaces' : null;
  const openPanel = locked ? null : panelView;
  const visualActiveItem = openPanel || activePage;
  const hasResolvedInitialAuth = useRef(false);

  useEffect(() => {
    const {data:{subscription}} = browserSupabase().auth.onAuthStateChange((event,session) => {
      setUser(session?.user ?? null);
      if (!hasResolvedInitialAuth.current && (event === 'INITIAL_SESSION' || event === 'SIGNED_IN')) {
        hasResolvedInitialAuth.current = true;
      }
    });
    return () => subscription.unsubscribe();
  },[]);
  // Preserve the existing temporary icon rail while a library panel is open.
  // The provider remains the sole owner of desktop/mobile interaction state.
  useEffect(() => {
    if (openPanel && panelSidebarState.current === null) {
      panelSidebarState.current = expanded;
      setExpanded(false);
    } else if (!openPanel && panelSidebarState.current !== null) {
      const restore = panelSidebarState.current;
      panelSidebarState.current = null;
      setExpanded(restore);
    }
  },[openPanel,expanded,setExpanded]);
  useEffect(() => {
    if (!isMobile) setMobileOpen(false);
  },[isMobile,setMobileOpen]);
  function startNewSpace() {if (isLocked?.()) return false;setSettingsOpen(false); if (onNewSpace?.() !== false) setMobileOpen(false);}
  function openMaterials() {
    if (isLocked?.()) return;
    setSettingsOpen(false);
    const result = openPanel === 'materials' ? onCloseMaterials?.() : onOpenMaterials?.();
    if (result !== false) onPanelViewChange?.(openPanel === 'materials' ? null : 'materials');
    if (result !== false) setMobileOpen(false);
  }
  async function openSpace(spaceId) {if (isLocked?.()) return false;setSettingsOpen(false); if (await onOpenSpace?.(spaceId) !== false) setMobileOpen(false);}
  function openSpacesLibrary() {
    if (isLocked?.()) return;
    setSettingsOpen(false);
    if (openPanel === 'spaces') {
      onPanelViewChange?.(null);
      setMobileOpen(false);
      return;
    }
    if (onShowHistory?.() !== false) {
      onPanelViewChange?.('spaces');
      setMobileOpen(false);
    }
  }
  async function retryRecentSpaces() {
    if (retryingSpaces) return;
    setRetryingSpaces(true);
    try {await onRetrySpaces?.();} finally {setRetryingSpaces(false);}
  }
  function updateAuthDialog(open) {
    if (!open) sessionStorage.setItem('spaceee-auth-prompt-dismissed','true');
    setAuthDialogOpen(open);
  }
  async function logOut() {
    if (isLocked?.()) return;
    const {error} = await browserSupabase().auth.signOut();
    if (error) throw error;
    await onLogout?.();
  }
  function openAuth(mode) {
    if (isLocked?.()) return;
    setAuthDialogMode(mode);
    setAuthDialogSession(session => session + 1);
    setAccountMenuOpen(false);
    setMobileOpen(false);
    setAuthDialogOpen(true);
  }
  function openSettings(focusSection = '') {
    if (isLocked?.()) return;
    setSettingsFocus(focusSection);
    setSettingsOpen(true);
    setAccountMenuOpen(false);
    setMobileOpen(false);
  }
  async function signOutFromMenu() {
    if (loggingOut) return;
    setLoggingOut(true);
    setLogoutError('');
    try {
      await logOut();
      setAccountMenuOpen(false);
    } catch {
      setLogoutError(tAccount('signOutError'));
    } finally {
      setLoggingOut(false);
    }
  }
  const metadataName = user?.user_metadata?.full_name || user?.user_metadata?.name;
  const accountName = typeof metadataName === 'string' ? metadataName : user?.email || t('guest');
  const accountDescription = user?.is_anonymous === false ? user.email || t('signedInWorkspace') : t('guestWorkspace');

  function sidebarContents() {
    const compact = !isMobile && !expanded;
    return <>
      <SidebarHeader className={styles.header}>
        <span className={styles.brand}>
          <Image src="/auth/iconspacee.svg" alt="" width={25} height={22}/>
          {exhibitionMode
            ? <span className={`${styles.exhibitionWordmark} ${headingClassName || ''}`}>Spaceee</span>
            : <span className={styles.wordmark}>Spaceeee</span>}
        </span>
        <SidebarTrigger disabled={locked} type="button" className={compact ? styles.compactBrand : styles.collapseButton} aria-label={t(isMobile ? 'closeSidebar' : compact ? 'expandSidebar' : 'collapseSidebar')} aria-expanded={isMobile ? true : expanded}>{compact ? <Image src="/auth/iconspacee.svg" alt="" width={25} height={22}/> : <Icon name="panel"/>}</SidebarTrigger>
      </SidebarHeader>
      <SidebarContent className={styles.sidebarContent}>
      <nav className={styles.actions} aria-label={t('sidebar')}>
        <SidebarMenu>
          <SidebarMenuItem><SidebarMenuButton disabled={locked} type="button" className={styles.action} isActive={!visualActiveItem && !settingsOpen && activeView === 'create'} tooltip={t('newSpace')} aria-label={t('newSpace')} aria-current={!visualActiveItem && !settingsOpen && activeView === 'create' ? 'page' : undefined} onClick={startNewSpace}><Icon name="new"/><span>{t('newSpace')}</span></SidebarMenuButton></SidebarMenuItem>
          <SidebarMenuItem><SidebarMenuButton disabled={locked} type="button" className={styles.action} isActive={visualActiveItem === 'materials'} tooltip={t('materialsLibrary')} aria-label={t('materialsLibrary')} aria-expanded={openPanel === 'materials'} onClick={openMaterials}><Icon name="materials"/><span>{t('materialsLibrary')}</span></SidebarMenuButton></SidebarMenuItem>
          <SidebarMenuItem><SidebarMenuButton disabled={locked} type="button" className={styles.action} isActive={visualActiveItem === 'spaces'} tooltip={t('spacesLibrary')} aria-label={t('spacesLibrary')} aria-current={visualActiveItem === 'spaces' ? 'page' : undefined} onClick={openSpacesLibrary}><Icon name="spaces"/><span>{t('spacesLibrary')}</span></SidebarMenuButton></SidebarMenuItem>
        </SidebarMenu>
      </nav>
      <section className={styles.history} aria-label={t('recentSpaces')}>
        {!compact && <div className={styles.recentHeader}><h2>{t('recentSpaces')}</h2><button type="button" className={styles.viewAll} disabled={locked} onClick={openSpacesLibrary}>{t('viewAll')}</button></div>}
        {compact ? null :
          <div className={styles.historyScroll}>
            {!historyReady && <p className={styles.historyEmpty}>{t('loadingSpaces')}</p>}
            {historyReady && spacesError && <div className={styles.historyError} role="status"><p>{t('spacesLoadError')}</p><button type="button" disabled={locked || retryingSpaces} aria-busy={retryingSpaces} onClick={retryRecentSpaces}>{retryingSpaces ? t('loadingSpaces') : t('retrySpaces')}</button></div>}
            {historyReady && spaces.length === 0 && !spacesError && <div className={styles.emptyRecent}><p>{t('emptyRecentTitle')}</p><span>{t('emptyRecent')}</span></div>}
            {spaces.slice(0,5).map(space => <div key={space.id} className={`${styles.spaceRow} ${activeSpaceId === space.id ? styles.activeSpace : ''}`}>
            <button type="button" className={styles.spaceButton} disabled={locked} aria-current={activeSpaceId === space.id ? 'page' : undefined} onClick={() => openSpace(space.id)} title={space.title}><span className={styles.spaceTitle}>{space.title || t('untitledSpace')}</span></button>
            </div>)}
          </div>}
      </section>
      </SidebarContent>
      <SidebarFooter className={styles.footer}>
        <SidebarMenu><SidebarMenuItem>
        <DropdownMenu open={!locked && accountMenuOpen} onOpenChange={open => {setAccountMenuOpen(open); if (open) setLogoutError('');}}>
          <DropdownMenuTrigger asChild>
            <SidebarMenuButton disabled={locked} type="button" size="lg" className={styles.accountButton} tooltip={`${accountName} · ${accountDescription}`} aria-label={tAccount('openMenu',{name:accountName})} aria-current={settingsOpen ? 'page' : undefined}>
              <span className={styles.avatar} aria-hidden="true">{accountName.charAt(0).toUpperCase()}</span>
              {!compact && <span className={styles.profile}><strong>{accountName}</strong><small>{accountDescription}</small></span>}
              {!compact && <ChevronsUpDown className={styles.accountChevron} size={15} strokeWidth={1.5} aria-hidden="true"/>}
            </SidebarMenuButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent side="top" align="start" sideOffset={8} collisionPadding={12} className="w-64 max-w-[calc(100vw-2rem)] rounded-xl border-[#e8e8e8] bg-white p-2 text-[#303030] shadow-[0_8px_28px_rgba(0,0,0,0.08)]">
            <DropdownMenuLabel className="px-3 py-2">
              <span className="block truncate text-sm font-medium text-[#303030]">{accountName}</span>
              <span className="mt-0.5 block truncate text-xs font-normal text-[#858585]">{accountDescription}</span>
            </DropdownMenuLabel>
            {user?.is_anonymous !== false && <>
              <DropdownMenuItem onSelect={() => openAuth('sign-in')}><LogIn aria-hidden="true"/><span>{tAccount('signIn')}</span></DropdownMenuItem>
              <DropdownMenuItem onSelect={() => openAuth('create')}><UserPlus aria-hidden="true"/><span>{tAccount('createAccount')}</span></DropdownMenuItem>
              <DropdownMenuSeparator/>
            </>}
            <DropdownMenuItem onSelect={() => openSettings()}><Settings2 aria-hidden="true"/><span>{tAccount('settings')}</span></DropdownMenuItem>
            <DropdownMenuItem onSelect={() => openSettings('language')}><Languages aria-hidden="true"/><span>{tAccount('language')}</span></DropdownMenuItem>
            {user?.is_anonymous === false && <>
              <DropdownMenuSeparator/>
              <DropdownMenuItem disabled={loggingOut} onSelect={event => {event.preventDefault(); void signOutFromMenu();}}><LogOut aria-hidden="true"/><span>{loggingOut ? tAccount('signingOut') : tAccount('signOut')}</span></DropdownMenuItem>
            </>}
            {logoutError && <p className="px-3 py-2 text-xs text-[#9a342e]" role="alert">{logoutError}</p>}
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem></SidebarMenu>
      </SidebarFooter>
    </>;
  }

  const panelOpen = Boolean(openPanel);
  const materialsOpen = openPanel === 'materials';
  const inlinePanelOpen = panelOpen && openPanel !== 'spaces' && !(isMobile && materialsOpen);
  return <>
    {!hideNavigation && <Sidebar variant="floating" collapsible="icon" id="workspace-sidebar" className={`${styles.sidebar} ${materialsOpen && !isMobile ? styles.materialsRail : ''}`} role="complementary" aria-label={t('sidebar')} mobileClassName={`${styles.drawer} ${exhibitionMode ? styles.galleryDrawer : ''}`} mobileTitle={t('mobileDialog')} mobileDescription={t('mobileDescription')}>{sidebarContents()}</Sidebar>}
    <div className={`${styles.workspace} ${styles.workspaceWithLibrary} ${inlinePanelOpen ? styles.panelExpanded : styles.panelCollapsed} ${materialsOpen && !isMobile ? styles.materialsOpen : ''}`}>
      <div className={styles.materialPanel}>
        <div className={`${styles.panelContent} ${materialsOpen ? styles.panelContentActive : ''}`}>{isValidElement(materialPanel) ? cloneElement(materialPanel,{open:materialsOpen,gallery:exhibitionMode}) : materialPanel}</div>
      </div>
      {!hideNavigation && <header className={styles.topBar}><SidebarTrigger disabled={locked} type="button" className={styles.mobileToggle} aria-label={t('openSidebar')}><Menu size={18} aria-hidden="true"/></SidebarTrigger></header>}
      <main className={`${styles.main} ${contentLayout === 'creation' ? styles.creationMain : ''} ${contentLayout === 'exhibition' ? styles.exhibitionMain : ''} ${inlinePanelOpen ? styles.withMaterialPanel : ''}`}>
        {openPanel === 'spaces' ? spacePanel : children}
      </main>
    </div>
  <SettingsPage onConnectionManagement={onConnectionManagement} open={!locked && settingsOpen} user={user} focusSection={settingsFocus} onOpenAuth={() => openAuth('create')} onLogout={logOut} onOpenChange={setSettingsOpen}/>
  <EmailPasswordAuthDialog key={authDialogSession} open={!locked && authDialogOpen} onOpenChange={updateAuthDialog} user={user} initialMode={authDialogMode} onAuthenticated={onLogout}/></>;
}
