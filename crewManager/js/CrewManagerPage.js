/**
 * CrewManagerPage Component
 *
 * Assembles the Crew Manager panel content from section components.
 * Sections: Crew (character grid), Title (command chain), Details.
 */
class CrewManagerPage extends Component {
	constructor(options = {}) {
		super(options);
		this._titleRows = null;
		this._titleSection = null;
		this._titleVisibilityToggle = null;
		this._statusBadgeToggle = null;
		this._detailsSection = null;
		this._expertToggle = null;
		this._cycleToggle = null;
		this._crewGrid = null;
		this._roleCharacters = {};
		this._hiddenCharacters = new Set();
		this._titleBlockedCharacters = new Set();
		this._roleOrder = ['commandant', 'comm', 'admin'];
		this._detailsHeaderSentinel = null;
		this._detailsHeaderObserver = null;
		this._savedState = CrewManagerStorage.load();
	}

	render() {
		this.element = this.createElement('div', { className: 'crew-manager-page' });

		const onCharacterClick = (filename) => this._detailsSection?.scrollAndHighlight(filename);

		// Crew section
		const crewSection = this._renderSection('crewmanager.section.crew', this._renderStatusBadgeToggle());
		this._crewGrid = new CrewCharacterGrid({ onCharacterClick });
		crewSection.appendChild(this._crewGrid.render());
		this.element.appendChild(crewSection);

		// Title section
		this._titleSection = this._renderSection('crewmanager.section.title', this._renderTitleVisibilityToggle());
		this._titleRows = new CrewTitleRows({ onCharacterClick });
		this._titleSection.appendChild(this._titleRows.render());
		this.element.appendChild(this._titleSection);

		// Details section
		const detailsSection = this._renderSection(
			'crewmanager.section.details',
			[this._renderNewDayButton(), this._renderDeathButton(), this._renderMoraleBoostButton(), this._renderExpertToggle(), this._renderCycleToggle()],
			true
		);
		this._detailsSection = new CrewDetailsSection({
			savedPlayers: this._savedState.players,
			onVisibilityChange: (filename, visible) => this._setCharacterVisible(filename, visible),
			onDeadChange: (filename, dead) => this._crewGrid?.setCharacterDead(filename, dead),
			onStatusChange: (filename, status) => this._crewGrid?.setCharacterStatus(filename, status),
			onActivityChange: (filename, activity) => this._crewGrid?.setCharacterActivity(filename, activity),
			onTitleEligibilityChange: (filename, eligible) => this._setCharacterTitleEligible(filename, eligible),
			onPlayerChange: (players) => CrewManagerStorage.savePlayers(players)
		});
		detailsSection.appendChild(this._detailsSection.render());
		this.element.appendChild(detailsSection);

		this.element.appendChild(this._renderResetButton());
		this._applySavedOptions();

		return this.element;
	}

	_renderSection(titleKey, headerButtons = null, sticky = false) {
		const section = this.createElement('div', { className: 'panel-section' });
		const headerClass = sticky ? 'crew-section-header crew-details-header' : 'crew-section-header';
		const header = this.createElement('div', { className: headerClass });
		const title = this.createElement('h4', { 'data-i18n': titleKey }, I18n.t(titleKey));
		header.appendChild(title);
		if (headerButtons) {
			const buttonsContainer = this.createElement('div', { className: 'crew-section-buttons' });
			(Array.isArray(headerButtons) ? headerButtons : [headerButtons]).forEach(button => {
				buttonsContainer.appendChild(button);
			});
			header.appendChild(buttonsContainer);
		}
		if (sticky) {
			this._detailsHeaderSentinel = this.createElement('div', { className: 'crew-section-sentinel' });
			this._detailsHeaderSentinel._stickyHeader = header;
			section.appendChild(this._detailsHeaderSentinel);
		}
		section.appendChild(header);
		return section;
	}

	onMount() {
		const scrollRoot = this.element.closest('.panel-content');
		if (!scrollRoot || !this._detailsHeaderSentinel || typeof IntersectionObserver === 'undefined') {
			return;
		}
		const padTop = parseFloat(getComputedStyle(scrollRoot).paddingTop) || 0;
		this._detailsHeaderObserver = new IntersectionObserver(([entry]) => {
			const header = entry.target._stickyHeader;
			const stuck = !entry.isIntersecting && entry.boundingClientRect.top <= entry.rootBounds.top;
			header.classList.toggle('crew-section-stuck', stuck);
		}, { root: scrollRoot, rootMargin: `-${padTop}px 0px 0px 0px`, threshold: [0, 1] });
		this._detailsHeaderObserver.observe(this._detailsHeaderSentinel);
	}

	onDestroy() {
		this._detailsHeaderObserver?.disconnect();
	}

	_renderStatusBadgeToggle() {
		if (!this._statusBadgeToggle) {
			this._statusBadgeToggle = new ToggleButton({
				id: 'crew-status-badge-toggle-btn',
				className: 'diplomacy-toggle-btn',
				icon: getResourceURL('pictures/ui/badges_group.png'),
				alt: '',
				activeColor: 'blue',
				initialState: Boolean(this._savedState.options.statusBadges),
				onToggle: (isActive) => {
					this.element?.classList.toggle('crew-status-badges-active', isActive);
					CrewManagerStorage.saveOptions({ statusBadges: isActive });
				}
			});
		}
		return this._statusBadgeToggle.render();
	}

	_renderTitleVisibilityToggle() {
		if (!this._titleVisibilityToggle) {
			this._titleVisibilityToggle = new ToggleButton({
				id: 'crew-title-visibility-btn',
				className: 'section-visibility-btn',
				icon: getResourceURL('pictures/ui/visibility.png'),
				alt: '',
				activeColor: 'blue',
				initialState: Boolean(this._savedState.options.titleVisible),
				onToggle: (isVisible) => {
					this._titleSection?.classList.toggle('panel-section--collapsed', !isVisible);
					CrewManagerStorage.saveOptions({ titleVisible: isVisible });
				}
			});
		}
		return this._titleVisibilityToggle.render();
	}

	_renderExpertToggle() {
		if (!this._expertToggle) {
			this._expertToggle = new ToggleButton({
				id: 'crew-expert-toggle-btn',
				className: 'diplomacy-toggle-btn',
				icon: getResourceURL('pictures/abilities/human/expert.png'),
				alt: '',
				activeColor: 'blue',
				initialState: Boolean(this._savedState.options.expert),
				onToggle: (isActive) => {
					this.element?.classList.toggle('crew-expert-active', isActive);
					this._updateControlsCardVisibility();
					CrewManagerStorage.saveOptions({ expert: isActive });
				}
			});
		}
		return this._expertToggle.render();
	}

	_renderNewDayButton() {
		const button = this.createElement('button', {
			className: 'crew-new-day-btn',
			type: 'button',
			'aria-label': I18n.t('crewmanager.new_day')
		});
		const label = this.createElement('span', {
			className: 'crew-new-day-label',
			'data-i18n': 'crewmanager.new_day'
		}, I18n.t('crewmanager.new_day'));
		const icon = this.createElement('img', {
			src: getResourceURL('pictures/ui/calendar.png'),
			alt: ''
		});
		button.appendChild(label);
		button.appendChild(icon);
		this.addEventListener(button, 'click', () => {
			new ConfirmationModal({
				title: I18n.t('crewmanager.new_day.confirm'),
				confirmLabel: I18n.t('crewmanager.new_day.yes'),
				cancelLabel: I18n.t('crewmanager.new_day.no'),
				panelElement: this.element?.closest('.app-panel'),
				onConfirm: () => this._detailsSection?.applyNewDay()
			}).open();
		});
		return button;
	}

	_renderDeathButton() {
		const button = this.createElement('button', {
			className: 'crew-death-btn',
			type: 'button',
			'aria-label': I18n.t('crewmanager.death')
		});
		const label = this.createElement('span', {
			className: 'crew-death-label',
			'data-i18n': 'crewmanager.death'
		}, I18n.t('crewmanager.death'));
		const icon = this.createElement('img', {
			src: getResourceURL('pictures/ui/dead.png'),
			alt: ''
		});
		button.appendChild(label);
		button.appendChild(icon);
		this.addEventListener(button, 'click', () => {
			new ConfirmationModal({
				title: I18n.t('crewmanager.death.confirm'),
				confirmLabel: I18n.t('crewmanager.death.yes'),
				cancelLabel: I18n.t('crewmanager.death.no'),
				panelElement: this.element?.closest('.app-panel'),
				onConfirm: () => this._detailsSection?.applyDeath()
			}).open();
		});
		return button;
	}

	_renderMoraleBoostButton() {
		const button = this.createElement('button', {
			className: 'crew-morale-boost-btn',
			type: 'button',
			'aria-label': I18n.t('crewmanager.morale_boost')
		});
		const label = this.createElement('span', {
			className: 'crew-morale-boost-label',
			'data-i18n': 'crewmanager.morale_boost'
		}, I18n.t('crewmanager.morale_boost'));
		const icon = this.createElement('img', {
			src: getResourceURL('pictures/abilities/human/radio.png'),
			alt: ''
		});
		button.appendChild(label);
		button.appendChild(icon);
		this.addEventListener(button, 'click', () => {
			new ConfirmationModal({
				title: I18n.t('crewmanager.morale_boost.confirm'),
				confirmLabel: I18n.t('crewmanager.morale_boost.yes'),
				cancelLabel: I18n.t('crewmanager.morale_boost.no'),
				panelElement: this.element?.closest('.app-panel'),
				onConfirm: () => this._detailsSection?.applyMoraleBoost()
			}).open();
		});
		return button;
	}

	_renderCycleToggle() {
		if (!this._cycleToggle) {
			this._cycleToggle = new ToggleButton({
				id: 'crew-cycle-toggle-btn',
				className: 'diplomacy-toggle-btn',
				icon: getResourceURL('pictures/ui/clock.png'),
				alt: '',
				activeColor: 'orange',
				initialState: Boolean(this._savedState.options.cycle),
				onToggle: (isActive) => {
					this.element?.classList.toggle('crew-cycle-active', isActive);
					this._updateControlsCardVisibility();
					CrewManagerStorage.saveOptions({ cycle: isActive });
				}
			});
		}
		return this._cycleToggle.render();
	}

	_applySavedOptions() {
		this.element?.classList.toggle('crew-expert-active',        Boolean(this._savedState.options.expert));
		this.element?.classList.toggle('crew-cycle-active',         Boolean(this._savedState.options.cycle));
		this.element?.classList.toggle('crew-status-badges-active', Boolean(this._savedState.options.statusBadges));
		this._titleSection?.classList.toggle('panel-section--collapsed', !Boolean(this._savedState.options.titleVisible));
		this._updateControlsCardVisibility();
	}

	_updateControlsCardVisibility() {
		const visible = Boolean(this._expertToggle?.getActive() || this._cycleToggle?.getActive());
		this._detailsSection?.setControlsVisible(visible);
	}

	_renderResetButton() {
		const wrapper = this.createElement('div', { className: 'panel-reset-row' });
		const btn = this.createElement('button', {
			className: 'panel-reset-btn',
			'data-i18n': 'crewmanager.reset'
		}, I18n.t('crewmanager.reset'));
		this.addEventListener(btn, 'click', () => {
			new ConfirmationModal({
				title: I18n.t('crewmanager.reset.confirm'),
				confirmLabel: I18n.t('crewmanager.reset.yes'),
				cancelLabel: I18n.t('crewmanager.reset.no'),
				panelElement: this.element?.closest('.app-panel'),
				onConfirm: () => this._openTimelineResetModal()
			}).open();
		});
		wrapper.appendChild(btn);
		return wrapper;
	}

	_openTimelineResetModal() {
		new CrewTimelineModal({
			title: I18n.t('crewmanager.timeline.title'),
			panelElement: this.element?.closest('.app-panel'),
			onSelect: (timeline) => this._resetForTimeline(timeline)
		}).open();
	}

	_resetForTimeline(timeline) {
		const hiddenByTimeline = {
			chaola:  ['andie.png', 'derek.png'],
			anderek: ['chao.png', 'finola.png'],
			neither: []
		};
		this._detailsSection?.reset({ hiddenCharacters: hiddenByTimeline[timeline] || [] });
	}

	setRoleCharacters(roleId, characterFiles) {
		this._roleCharacters[roleId] = characterFiles;
		this._renderRoleCharacters(roleId);
		this._updateCrewGridTitles();
	}

	_setCharacterVisible(filename, visible) {
		if (visible) {
			this._hiddenCharacters.delete(filename);
		} else {
			this._hiddenCharacters.add(filename);
		}
		this._crewGrid?.setCharacterVisible(filename, visible);
		Object.keys(this._roleCharacters).forEach(roleId => this._renderRoleCharacters(roleId));
		this._updateCrewGridTitles();
	}

	_setCharacterTitleEligible(filename, eligible) {
		if (eligible) {
			this._titleBlockedCharacters.delete(filename);
		} else {
			this._titleBlockedCharacters.add(filename);
		}
		Object.keys(this._roleCharacters).forEach(roleId => this._renderRoleCharacters(roleId));
		this._updateCrewGridTitles();
	}

	_canReceiveTitle(filename) {
		return !this._hiddenCharacters.has(filename) && !this._titleBlockedCharacters.has(filename);
	}

	_renderRoleCharacters(roleId) {
		const visibleCharacters = (this._roleCharacters[roleId] || [])
			.filter(filename => this._canReceiveTitle(filename));
		this._titleRows?.setRoleCharacters(roleId, visibleCharacters);
	}

	_updateCrewGridTitles() {
		const rolesByCharacter = {};
		this._roleOrder.forEach(roleId => {
			const currentHolder = (this._roleCharacters[roleId] || [])
				.find(filename => this._canReceiveTitle(filename));
			if (!currentHolder) return;

			if (!rolesByCharacter[currentHolder]) {
				rolesByCharacter[currentHolder] = [];
			}
			rolesByCharacter[currentHolder].push(roleId);
		});

		CharacterData.available
			.filter(filename => filename !== Constants.DEFAULT_AVATAR)
			.forEach(filename => this._crewGrid?.setCharacterTitles(filename, rolesByCharacter[filename] || []));
	}

	getAvatarGroups() {
		return this._detailsSection?.getAvatarGroups?.() || null;
	}

	getAvatarAbilities(filename) {
		return this._detailsSection?.getAvatarAbilities?.(filename) || [];
	}

	getAvatarHealth(filename) {
		return this._detailsSection?.getAvatarHealth?.(filename) ?? null;
	}

	importAvatarAbilities(filename, abilities, mushAbilities) {
		this._detailsSection?.importAvatarAbilities?.(filename, abilities, mushAbilities);
	}

	scrollAndHighlight(filename) {
		this._detailsSection?.scrollAndHighlight(filename);
	}
}

var _global = typeof window !== 'undefined' ? window : self;
_global.CrewManagerPage = CrewManagerPage;
