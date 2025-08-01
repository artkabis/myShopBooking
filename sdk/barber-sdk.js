(function () {
    'use strict';

    // Configuration du SDK
    const SDK_CONFIG = {
        VERSION: '1.0.0',
        API_BASE_URL: 'https://barbershopbooking.artkabis.fr/api',
        WIDGET_STYLES: {
            width: '400px',
            height: '600px',
            zIndex: 9999
        }
    };

    // Classes CSS pour le widget
    const CSS_CLASSES = {
        widget: 'barber-widget',
        overlay: 'barber-overlay',
        iframe: 'barber-iframe',
        closed: 'barber-closed',
        opened: 'barber-opened',
        closing: 'barber-closing',
        positionRight: 'barber-position-right',
        positionLeft: 'barber-position-left',
        positionCenter: 'barber-position-center'
    };

    // Gestionnaire d'événements
    class EventManager {
        constructor() {
            this.observers = new Map();
        }

        register(eventType, callback) {
            if (!this.observers.has(eventType)) {
                this.observers.set(eventType, []);
            }
            this.observers.get(eventType).push(callback);
        }

        emit(eventType, data) {
            const callbacks = this.observers.get(eventType) || [];
            callbacks.forEach(callback => callback(data));
        }
    }

    // Configuration du widget
    class WidgetConfig {
        constructor(element) {
            this.element = element;
            this.validate();
        }

        validate() {
            if (!this.getShopId()) {
                throw new Error('BARBER SDK: Missing data-shop-id parameter');
            }
        }

        getShopId() {
            return this.element.getAttribute('data-shop-id');
        }

        getEnvironment() {
            return this.element.getAttribute('data-env') || 'prod';
        }

        getPosition() {
            return this.element.getAttribute('data-position') || 'right';
        }

        getTheme() {
            return this.element.getAttribute('data-theme') || 'modern';
        }

        getServices() {
            const services = this.element.getAttribute('data-services');
            return services ? services.split(',') : [];
        }

        getBarbers() {
            const barbers = this.element.getAttribute('data-barbers');
            return barbers ? barbers.split(',') : [];
        }

        isAutoOpen() {
            return this.element.getAttribute('data-auto-open') === 'true';
        }

        getOpenDelay() {
            const delay = this.element.getAttribute('data-open-delay');
            return delay ? parseInt(delay) : 0;
        }
    }

    // Construction d'URL
    class URLBuilder {
        constructor(config) {
            this.config = config;
            this.baseUrl = this.getBaseUrl();
            this.params = new URLSearchParams();
        }

        getBaseUrl() {
            const env = this.config.getEnvironment();
            switch (env) {
                case 'dev': return 'http://localhost:3000';
                case 'staging': return 'https://staging-booking.barbershop.com';
                case 'prod': return 'https://barbershopbooking.artkabis.fr';
                default: return 'http://localhost:3000';
            }
        }

        addParam(key, value) {
            if (value !== null && value !== undefined) {
                this.params.set(key, value);
            }
            return this;
        }

        build() {
            // Paramètres obligatoires
            this.addParam('sdk', '1')
                .addParam('shopId', this.config.getShopId())
                .addParam('theme', this.config.getTheme())
                .addParam('services', this.config.getServices().join(','))
                .addParam('barbers', this.config.getBarbers().join(','));

            return `${this.baseUrl}?${this.params.toString()}`;
        }
    }

    // Widget principal
    class BarberWidget {
        constructor(config, container) {
            this.config = config;
            this.container = container;
            this.eventManager = new EventManager();
            this.iframe = null;
            this.overlay = null;
            this.isOpen = false;
            this.closeTimeout = null;

            this.init();
        }

        init() {
            this.createElements();
            this.setupEventListeners();
            this.setupMessageHandling();

            if (this.config.isAutoOpen()) {
                setTimeout(() => this.open(), this.config.getOpenDelay());
            }
        }

        createElements() {
            // Création de l'overlay
            this.overlay = document.createElement('div');
            this.overlay.className = `${CSS_CLASSES.overlay} ${CSS_CLASSES.closed}`;
            this.overlay.addEventListener('click', () => this.close());

            // Création de l'iframe
            this.iframe = document.createElement('iframe');
            this.iframe.className = `${CSS_CLASSES.iframe} ${CSS_CLASSES.closed}`;
            this.iframe.setAttribute('frameborder', '0');
            this.iframe.setAttribute('scrolling', 'no');
            this.iframe.setAttribute('allow', 'payment');

            // Positionnement
            const position = this.config.getPosition();
            this.iframe.classList.add(CSS_CLASSES[`position${position.charAt(0).toUpperCase() + position.slice(1)}`]);

            // Construction de l'URL
            const urlBuilder = new URLBuilder(this.config);
            this.iframe.src = urlBuilder.build();

            // Ajout au DOM
            this.container.appendChild(this.overlay);
            this.container.appendChild(this.iframe);
        }

        setupEventListeners() {
            // Écoute des clics sur les éléments avec data-barber-action
            document.addEventListener('click', (event) => {
                const target = event.target;
                if (target.hasAttribute('data-barber-action')) {
                    const action = target.getAttribute('data-barber-action');
                    this.handleAction(action);
                }
            });

            // Écoute des changements de hash
            window.addEventListener('hashchange', () => {
                const hash = window.location.hash;
                if (hash.startsWith('#barber-action-')) {
                    const action = hash.replace('#barber-action-', '');
                    this.handleAction(action);
                }
            });
        }

        setupMessageHandling() {
            window.addEventListener('message', (event) => {
                if (event.origin !== new URL(this.iframe.src).origin) {
                    return;
                }

                const { type, data } = event.data;
                this.handleMessage(type, data);
            });
        }

        handleAction(action) {
            switch (action) {
                case 'open':
                    this.open();
                    break;
                case 'close':
                    this.close();
                    break;
                default:
                    console.warn('Unknown action:', action);
            }
        }

        handleMessage(type, data) {
            switch (type) {
                case 'resize':
                    this.setHeight(data.height);
                    break;
                case 'close':
                    this.close();
                    break;
                case 'booking-completed':
                    this.eventManager.emit('booking-completed', data);
                    break;
                case 'step-changed':
                    this.eventManager.emit('step-changed', data);
                    break;
                default:
                    console.warn('Unknown message type:', type);
            }
        }

        open() {
            if (this.isOpen) return;

            this.isOpen = true;
            clearTimeout(this.closeTimeout);

            this.overlay.classList.remove(CSS_CLASSES.closed);
            this.overlay.classList.add(CSS_CLASSES.opened);

            this.iframe.classList.remove(CSS_CLASSES.closed);
            this.iframe.classList.add(CSS_CLASSES.opened);

            document.body.style.overflow = 'hidden';
            this.eventManager.emit('widget-opened');
        }

        close() {
            if (!this.isOpen) return;

            this.isOpen = false;
            this.iframe.classList.add(CSS_CLASSES.closing);

            this.closeTimeout = setTimeout(() => {
                this.overlay.classList.remove(CSS_CLASSES.opened);
                this.overlay.classList.add(CSS_CLASSES.closed);

                this.iframe.classList.remove(CSS_CLASSES.opened, CSS_CLASSES.closing);
                this.iframe.classList.add(CSS_CLASSES.closed);

                document.body.style.overflow = '';
                this.eventManager.emit('widget-closed');
            }, 300);
        }

        setHeight(height) {
            this.iframe.style.height = `${height}px`;
        }

        on(event, callback) {
            this.eventManager.register(event, callback);
        }

        postMessage(message) {
            if (this.iframe.contentWindow) {
                this.iframe.contentWindow.postMessage(message, '*');
            }
        }
    }

    // Initialisation du SDK
    function initBarberSDK() {
        try {
            // Injection du CSS
            injectCSS();

            // Recherche de l'élément de configuration
            const configElement = document.querySelector('.barber-widget-config');
            if (!configElement) {
                throw new Error('BARBER SDK: No .barber-widget-config element found');
            }

            // Création de la configuration
            const config = new WidgetConfig(configElement);

            // Création du widget
            const widget = new BarberWidget(config, document.body);

            // Exposition de l'API globale
            window.BarberSDK = {
                widget: widget,
                open: () => widget.open(),
                close: () => widget.close(),
                on: (event, callback) => widget.on(event, callback)
            };

            console.log('Barber SDK initialized successfully');

        } catch (error) {
            console.error('Failed to initialize Barber SDK:', error);
        }
    }

    // Injection du CSS
    function injectCSS() {
        const link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href = 'barber-sdk.css';
        document.head.appendChild(link);
    }

    // Auto-initialisation
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initBarberSDK);
    } else {
        initBarberSDK();
    }

})();