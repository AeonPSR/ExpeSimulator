/**
 * Project Manager Page
 *
 * Main content area for the Project Manager panel.
 */
class ProjectManagerPage extends Component {
	constructor(options = {}) {
		super(options);
		this._infoSection = null;
		this._infoVisibilityToggle = null;
		this._countersSection = null;
		this._countersVisibilityToggle = null;
		this._counterValueElements = {};
		this._expertToggle = null;
		this._nofToggle = null;
		this._priorityToggle = null;
		this._namesToggle = null;
		this._sentinels = [];
		this._stuckObserver = null;
		this._savedState = ProjectManagerStorage.load();
		this._restoringState = false;
		this._bulkUpdating = false;
	}

	render() {
		this.element = this.createElement('div', { className: 'project-manager-page' });

		// Active Projects section
		const activeSection = this._renderSection('projectmanager.section.active');
		this._activeGrid = this.createElement('div', {
			className: 'project-card-aeon-grid project-card-aeon-grid--active'
		});
		this._activeSlots = Array.from({ length: 3 }, () => {
			const slot = this.createElement('div', { className: 'project-card-aeon-active-slot' });
			slot.appendChild(this._renderEmptyActiveSlot());
			const finishButton = this.createElement('button', {
				className: 'project-card-aeon-finish-btn',
				type: 'button',
				disabled: true,
				'data-i18n': 'projectmanager.finish'
			}, I18n.t('projectmanager.finish'));
			this.addEventListener(finishButton, 'click', () => {
				if (slot._activeCard) {
					this._finishActiveProject(slot._activeCard);
				}
			});
			slot.appendChild(finishButton);
			slot._finishButton = finishButton;
			this._activeGrid.appendChild(slot);
			return slot;
		});
		activeSection.appendChild(this._activeGrid);
		this.element.appendChild(activeSection);

		// Informations section (collapsible)
		this._infoSection = this._renderSection('projectmanager.section.info', this._renderInfoVisibilityToggle());
		this._infoPanel = new InfoPanel({
			className: 'project-manager-info-panel',
			content: this._renderInfoContent()
		});
		this._infoSection.appendChild(this._infoPanel.render());
		this.addEventListener(document, 'i18n:change', () => {
			const body = this._infoPanel.element?.querySelector('.info-panel-body');
			if (body) body.innerHTML = this._renderInfoContent();
		});
		this.element.appendChild(this._infoSection);

		// Counters section (collapsible)
		this._countersSection = this._renderSection('projectmanager.section.counters', this._renderCountersVisibilityToggle());
		this._countersPanel = this.createElement('div', { className: 'project-counters-panel' });
		[
			['pool', 'projectmanager.counters.pool'],
			['nexus', 'projectmanager.counters.nexus'],
			['done', 'projectmanager.counters.done'],
			['discarded', 'projectmanager.counters.discarded']
		].forEach(([key, labelKey]) => {
			const cell = this.createElement('div', { className: 'project-counter-cell' });
			const value = this.createElement('span', { className: 'project-counter-value' }, '0');
			const label = this.createElement('span', {
				className: 'project-counter-label',
				'data-i18n': labelKey
			}, I18n.t(labelKey));
			cell.appendChild(value);
			cell.appendChild(label);
			this._countersPanel.appendChild(cell);
			this._counterValueElements[key] = value;
		});
		this._countersSection.appendChild(this._countersPanel);
		this.element.appendChild(this._countersSection);

		// Details section
		const detailsSection = this._renderSection('projectmanager.section.details', [
			this._renderNofToggle(),
			this._renderPriorityToggle(),
			this._renderNamesToggle(),
			this._renderExpertToggle()
		]);
		this._cards = ProjectData
			.filter(p => p.type === 'neron')
			.map(project => new ProjectCard({
				project,
				canActivateCore: () => this._cards.filter(card => card.isCore()).length < 3,
				onCoreSelectionChange: () => this._updateCoreAvailability(),
				onStatusChange: () => {
					if (this._restoringState || this._bulkUpdating) return;
					this._reorderCards();
					this._saveState();
				}
			}));
		this._sortCards();
		this._detailsList = this.createElement('div', { className: 'project-card-aeon-details-list' });
		this._detailsGridByEfficiency = new Map();
		[...new Set(this._cards.map(card => card.project.efficiency))]
			.sort((a, b) => a - b)
			.forEach(efficiency => {
				const group = this.createElement('div', { className: 'project-card-aeon-efficiency-group' });
				const grid = this.createElement('div', {
					className: 'project-card-aeon-grid project-card-aeon-grid--details'
				});
				group.appendChild(grid);
				this._detailsList.appendChild(group);
				this._detailsGridByEfficiency.set(efficiency, grid);
			});
		this._cards.forEach(card => {
			card.render();
			this._detailsGridByEfficiency.get(card.project.efficiency).appendChild(card.element);
		});
		this._assignCardZIndexes();
		detailsSection.appendChild(this._detailsList);
		this.element.appendChild(detailsSection);
		this._restoreStatuses();

		ProjectNameService.loadDisplayNamesByInternal().then(namesByInternal => {
			this._cards.forEach(card => card.setDisplayNames(namesByInternal.get(card.project.name)));
		});

		this.element.appendChild(this._renderResetButton());

		return this.element;
	}

	_updateCoreAvailability() {
		const limitReached = this._cards.filter(card => card.isCore()).length >= 3;
		this._cards.forEach(card => card.setCoreLimitReached(limitReached));
	}

	replaceActiveProjects(projectNames) {
		const selectedNames = new Set(projectNames);
		this._bulkUpdating = true;
		this._cards.filter(card => card.isCore()).forEach(card => card.setStatus(null));
		this._cards
			.filter(card => selectedNames.has(card.project.name))
			.forEach(card => card.setStatus('core'));
		this._bulkUpdating = false;
		this._reorderCards();
		this._saveState();
	}

	focusActiveProjects() {
		this._activeGrid.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
		this._activeGrid.classList.remove('import-highlight');
		void this._activeGrid.offsetWidth;
		this._activeGrid.classList.add('import-highlight');
		this._activeGrid.addEventListener('animationend', () => {
			this._activeGrid.classList.remove('import-highlight');
		}, { once: true });
	}

	// Unmarked/core first, then done, then bin; each group sorted most costly → least.
	_sortCards() {
		this._cards.sort((a, b) => {
			const bucketDifference = a.getSortBucket() - b.getSortBucket();
			if (bucketDifference !== 0) return bucketDifference;
			return b.project.averageAP_0skill - a.project.averageAP_0skill;
		});
	}

	_reorderCards() {
		const previous = this._cards.map(card => [card.element, card.element.getBoundingClientRect()]);
		this._sortCards();
		this._assignCardZIndexes();
		let activeSlotIndex = 0;
		this._activeSlots.forEach(slot => {
			slot._activeCard = null;
		});
		this._cards.forEach(card => {
			if (card.isCore() && activeSlotIndex < this._activeSlots.length) {
				const slot = this._activeSlots[activeSlotIndex++];
				slot._activeCard = card;
				slot.insertBefore(card.element, slot._finishButton);
			} else {
				this._detailsGridByEfficiency.get(card.project.efficiency).appendChild(card.element);
			}
		});
		this._activeSlots.forEach(slot => {
			slot.classList.toggle('project-card-aeon-active-slot--filled', Boolean(slot._activeCard));
			slot._finishButton.disabled = !slot._activeCard;
		});
		this._animateReorder(previous);
		this._updateCounters();
	}

	_finishActiveProject(completedCard) {
		const activeCards = this._cards.filter(card => card.isCore());
		this._bulkUpdating = true;
		activeCards.forEach(card => {
			card.setStatus(card === completedCard ? 'done' : 'bin');
		});
		this._bulkUpdating = false;
		this._reorderCards();
		this._saveState();
	}

	_renderEmptyActiveSlot() {
		const card = this.createElement('div', {
			className: 'project-card-aeon project-card-aeon--empty',
			'aria-hidden': 'true'
		});
		card.appendChild(this.createElement('div', {
			className: 'project-card-aeon-image project-card-aeon-image--empty'
		}));

		const skills = this.createElement('div', {
			className: 'project-card-aeon-row project-card-aeon-skills'
		});
		skills.appendChild(this.createElement('div', { className: 'project-card-aeon-cell' }));
		skills.appendChild(this.createElement('div', { className: 'project-card-aeon-cell' }));
		card.appendChild(skills);

		const efficiency = this.createElement('div', {
			className: 'project-card-aeon-row project-card-aeon-efficiency'
		});
		[
			['projectmanager.efficiency.min', I18n.t('projectmanager.efficiency.min')],
			['projectmanager.efficiency.max', I18n.t('projectmanager.efficiency.max')]
		].forEach(([labelKey, label]) => {
			const cell = this.createElement('div', {
				className: 'project-card-aeon-cell project-card-aeon-efficiency-cell'
			});
			cell.appendChild(this.createElement('span', { className: 'project-card-aeon-pct' }, 'X%'));
			cell.appendChild(this.createElement('span', {
				className: 'project-card-aeon-label',
				'data-i18n': labelKey
			}, label));
			efficiency.appendChild(cell);
		});
		card.appendChild(efficiency);
		return card;
	}

	_assignCardZIndexes() {
		this._cards.forEach((card, index) => {
			card.element.style.zIndex = 50 - index;
		});
	}

	// FLIP: play each card from its previous position to the new one.
	_animateReorder(previous) {
		previous.forEach(([element, prevRect]) => {
			const nextRect = element.getBoundingClientRect();
			const deltaX = prevRect.left - nextRect.left;
			const deltaY = prevRect.top - nextRect.top;
			if (deltaX === 0 && deltaY === 0) return;
			element.style.transition = 'none';
			element.style.transform = `translate(${deltaX}px, ${deltaY}px)`;
		});

		requestAnimationFrame(() => {
			previous.forEach(([element]) => {
				if (!element.style.transform) return;
				element.classList.add('project-card-aeon-moving');
				element.style.transition = '';
				element.style.transform = '';
				element.addEventListener('transitionend', () => {
					element.classList.remove('project-card-aeon-moving');
				}, { once: true });
			});
		});
	}

	_updateCounters() {
		if (!this._cards) return;
		const pool = this._cards.filter(card => !card.getStatus()).length;
		const nexus = this._cards.filter(card => card.isCore()).length;
		const done = this._cards.filter(card => card.getStatus() === 'done').length;
		const discarded = this._cards.filter(card => card.getStatus() === 'bin').length;
		if (this._counterValueElements.pool) this._counterValueElements.pool.textContent = pool;
		if (this._counterValueElements.nexus) this._counterValueElements.nexus.textContent = nexus;
		if (this._counterValueElements.done) this._counterValueElements.done.textContent = done;
		if (this._counterValueElements.discarded) this._counterValueElements.discarded.textContent = discarded;
	}

	_renderSection(titleKey, headerButtons = null) {
		const section = this.createElement('div', { className: 'panel-section' });
		const sentinel = this.createElement('div', { className: 'project-section-sentinel' });
		const header = this.createElement('div', { className: 'project-section-header' });
		const title = this.createElement('h4', { 'data-i18n': titleKey }, I18n.t(titleKey));
		header.appendChild(title);
		if (headerButtons) {
			const buttonsContainer = this.createElement('div', { className: 'project-section-buttons' });
			(Array.isArray(headerButtons) ? headerButtons : [headerButtons]).forEach(button => {
				buttonsContainer.appendChild(button);
			});
			header.appendChild(buttonsContainer);
		}
		section.appendChild(sentinel);
		section.appendChild(header);
		sentinel._stickyHeader = header;
		this._sentinels.push(sentinel);
		return section;
	}

	_renderInfoContent() {
		return `
			<p>${I18n.t('projectmanager.info.expert.before')} <img src="${getResourceURL('pictures/abilities/human/expert.png')}" alt=""> ${I18n.t('projectmanager.info.expert.after')}</p>
			<p>${I18n.t('projectmanager.info.relay')}</p>
			<p>${I18n.t('projectmanager.info.skills.none')}</p>
			<p>${I18n.t('projectmanager.info.skills.one')}</p>
			<p>${I18n.t('projectmanager.info.skills.two')}</p>
			<p>${I18n.t('projectmanager.info.skills.four')}</p>
			<p></p>
			<p class="project-manager-info-line"><img src="${getResourceURL('pictures/abilities/human/neron.png')}" alt="">${I18n.t('projectmanager.info.nof')}</p>
			<p class="project-manager-info-line"><img src="${getResourceURL('pictures/abilities/human/panique.png')}" alt="">${I18n.t('projectmanager.info.priority')}</p>
		`;
	}

	_renderExpertToggle() {
		if (!this._expertToggle) {
			this._expertToggle = new ToggleButton({
				id: 'project-expert-toggle-btn',
				className: 'diplomacy-toggle-btn',
				icon: getResourceURL('pictures/abilities/human/expert.png'),
				alt: '',
				activeColor: 'blue',
				initialState: this._savedState.options.expert,
				onToggle: (isActive) => {
					this.element?.classList.toggle('project-expert-active', isActive);
					this._saveState();
				}
			});
		}
		return this._expertToggle.render();
	}

	_renderNofToggle() {
		if (!this._nofToggle) {
			this._nofToggle = new ToggleButton({
				id: 'project-nof-toggle-btn',
				className: 'diplomacy-toggle-btn project-expert-extra',
				icon: getResourceURL('pictures/abilities/human/neron.png'),
				alt: '',
				activeColor: 'blue',
				initialState: this._savedState.options.nof,
				onToggle: (isActive) => {
					this._cards.forEach(card => card.setNofMode(isActive));
					this._saveState();
				}
			});
		}
		return this._nofToggle.render();
	}

	_renderPriorityToggle() {
		if (!this._priorityToggle) {
			this._priorityToggle = new ToggleButton({
				id: 'project-priority-toggle-btn',
				className: 'diplomacy-toggle-btn project-expert-extra',
				icon: getResourceURL('pictures/abilities/human/panique.png'),
				alt: '',
				activeColor: 'blue',
				initialState: this._savedState.options.priority,
				onToggle: (isActive) => {
					this._cards.forEach(card => card.setPriorityMode(isActive));
					this._saveState();
				}
			});
		}
		return this._priorityToggle.render();
	}

	_renderNamesToggle() {
		if (!this._namesToggle) {
			this._namesToggle = new ToggleButton({
				id: 'project-names-toggle-btn',
				className: 'diplomacy-toggle-btn',
				icon: getResourceURL('pictures/ui/book.png'),
				alt: '',
				activeColor: 'blue',
				initialState: this._savedState.options.names,
				onToggle: (isActive) => {
					this.element?.classList.toggle('project-names-active', isActive);
					this._saveState();
				}
			});
		}
		return this._namesToggle.render();
	}

	_renderInfoVisibilityToggle() {
		if (!this._infoVisibilityToggle) {
			this._infoVisibilityToggle = new ToggleButton({
				id: 'project-info-visibility-btn',
				className: 'section-visibility-btn',
				icon: getResourceURL('pictures/ui/visibility.png'),
				alt: '',
				activeColor: 'blue',
				initialState: this._savedState.options.infoVisible,
				onToggle: (isVisible) => {
					this._infoSection?.classList.toggle('panel-section--collapsed', !isVisible);
					this._saveState();
				}
			});
		}
		return this._infoVisibilityToggle.render();
	}

	_renderCountersVisibilityToggle() {
		if (!this._countersVisibilityToggle) {
			this._countersVisibilityToggle = new ToggleButton({
				id: 'project-counters-visibility-btn',
				className: 'section-visibility-btn',
				icon: getResourceURL('pictures/ui/visibility.png'),
				alt: '',
				activeColor: 'blue',
				initialState: this._savedState.options.countersVisible,
				onToggle: (isVisible) => {
					this._countersSection?.classList.toggle('panel-section--collapsed', !isVisible);
					this._saveState();
				}
			});
		}
		return this._countersVisibilityToggle.render();
	}

	onMount() {
		const scrollRoot = this.element.closest('.panel-content');
		if (!scrollRoot || typeof IntersectionObserver === 'undefined') {
			return;
		}
		const padTop = parseFloat(getComputedStyle(scrollRoot).paddingTop) || 0;
		this._stuckObserver = new IntersectionObserver((entries) => {
			entries.forEach((entry) => {
				const header = entry.target._stickyHeader;
				const stuck = !entry.isIntersecting && entry.boundingClientRect.top <= entry.rootBounds.top;
				header.classList.toggle('project-section-stuck', stuck);
			});
		}, { root: scrollRoot, rootMargin: `-${padTop}px 0px 0px 0px`, threshold: [0, 1] });
		this._sentinels.forEach((sentinel) => this._stuckObserver.observe(sentinel));
	}

	onDestroy() {
		this._stuckObserver?.disconnect();
	}

	_renderResetButton() {
		const wrapper = this.createElement('div', { className: 'panel-reset-row' });
		const btn = this.createElement('button', {
			className: 'panel-reset-btn',
			'data-i18n': 'projectmanager.reset'
		}, I18n.t('projectmanager.reset'));
		this.addEventListener(btn, 'click', () => {
			new ConfirmationModal({
				title: I18n.t('projectmanager.reset.confirm'),
				confirmLabel: I18n.t('projectmanager.reset.yes'),
				cancelLabel: I18n.t('projectmanager.reset.no'),
				panelElement: this.element?.closest('.app-panel'),
				onConfirm: () => this._resetProjects()
			}).open();
		});
		wrapper.appendChild(btn);
		return wrapper;
	}

	_resetProjects() {
		this._bulkUpdating = true;
		this._cards.forEach(card => card.setStatus(null));
		this._bulkUpdating = false;
		this._reorderCards();
		this._saveState();
	}

	_restoreStatuses() {
		this._restoringState = true;
		this._cards.forEach(card => card.setStatus(this._savedState.statuses[card.project.name] || null));
		this._restoringState = false;
		this._reorderCards();
		this.element.classList.toggle('project-expert-active', this._savedState.options.expert);
		this.element.classList.toggle('project-names-active', this._savedState.options.names);
		this._infoSection.classList.toggle('panel-section--collapsed', !this._savedState.options.infoVisible);
		this._countersSection.classList.toggle('panel-section--collapsed', !this._savedState.options.countersVisible);
		this._cards.forEach(card => {
			card.setNofMode(this._savedState.options.nof);
			card.setPriorityMode(this._savedState.options.priority);
		});
	}

	_saveState() {
		if (this._restoringState || !this._cards) return;
		const statuses = {};
		this._cards.forEach(card => {
			if (card.getStatus()) statuses[card.project.name] = card.getStatus();
		});
		ProjectManagerStorage.save({
			options: {
				expert: this._expertToggle?.getActive() || false,
				nof: this._nofToggle?.getActive() || false,
				priority: this._priorityToggle?.getActive() || false,
				names: this._namesToggle?.getActive() || false,
				infoVisible: this._infoVisibilityToggle?.getActive() !== false,
				countersVisible: this._countersVisibilityToggle?.getActive() !== false
			},
			statuses
		});
	}
}

var _global = typeof window !== 'undefined' ? window : self;
_global.ProjectManagerPage = ProjectManagerPage;
