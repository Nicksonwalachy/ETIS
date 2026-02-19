// --- CONFIGURAÇÃO FIREBASE ---
// SUBSTITUA COM SUAS CHAVES DO CONSOLE FIREBASE
const firebaseConfig = {
  apiKey: "AIzaSyAQtDfspoWG990e4tc3BfYz31Y8fSDosAU",
  authDomain: "etis-fc953.firebaseapp.com",
  projectId: "etis-fc953",
  storageBucket: "etis-fc953.firebasestorage.app",
  messagingSenderId: "661321951063",
  appId: "1:661321951063:web:5aa1e007dd6c7e5f494012",
  measurementId: "G-D74PPR9R7M"
};

firebase.initializeApp(firebaseConfig);
const db = firebase.firestore();
const authFb = firebase.auth();

// --- ESTADO GLOBAL ---
const state = {
    user: null, // { uid, role, diretoria, nome }
    collaborators: [], // Lista de colab da diretoria
    selectedCollabId: null,
    currentChapter: 'intro',
    currentTab: 'guia', // guia, entrada, resultados
    cache: {} // Cache de avaliações carregadas
};

// --- AUTENTICAÇÃO E INICIALIZAÇÃO ---
const auth = {
    init: () => {
        authFb.onAuthStateChanged(async (u) => {
            if (u) {
                // Buscar dados extras do usuario
                const doc = await db.collection('users').doc(u.uid).get();
                if (!doc.exists) { alert("Usuário sem registro no DB."); return; }
                
                state.user = { uid: u.uid, ...doc.data() };
                document.getElementById('login-screen').classList.add('hidden');
                document.getElementById('app-screen').classList.remove('hidden');
                ui.setupUserUI();
                await data.loadCollaborators();
                app.render();
            } else {
                state.user = null;
                document.getElementById('login-screen').classList.remove('hidden');
                document.getElementById('app-screen').classList.add('hidden');
            }
        });

        document.getElementById('login-form').addEventListener('submit', (e) => {
            e.preventDefault();
            const email = document.getElementById('email').value;
            const pass = document.getElementById('password').value;
            authFb.signInWithEmailAndPassword(email, pass).catch(err => {
                alert("Erro: " + err.message);
            });
        });
    },
    logout: () => authFb.signOut()
};

// --- CAMADA DE DADOS (Data Layer) ---
const data = {
    loadCollaborators: async () => {
        let q = db.collection('colaboradores');
        
        // Regra de Negócio: Filtro de Diretoria
        if (state.user.role !== 'admin') {
            q = q.where('diretoria', '==', state.user.diretoria);
        }

        const snap = await q.get();
        state.collaborators = snap.docs.map(d => ({id: d.id, ...d.data()}));
        ui.populateCollabSelect();
    },

    saveAssessment: async (collection, dataObj) => {
        if (!state.selectedCollabId) return alert("Selecione um colaborador.");
        if (state.user.role !== 'admin') return alert("Apenas RH pode salvar.");

        const payload = {
            ...dataObj,
            colaboradorId: state.selectedCollabId,
            diretorNome: document.getElementById('input-director-name').value, // Obrigatório
            diretoria: state.collaborators.find(c => c.id === state.selectedCollabId).diretoria,
            updatedAt: firebase.firestore.FieldValue.serverTimestamp()
        };

        // Usar collabId como ID do documento para facilitar busca 1:1
        await db.collection(collection).doc(state.selectedCollabId).set(payload);
        alert("Dados salvos com sucesso!");
        app.render(); // Recarrega para mostrar resultados
    },

    getAssessment: async (collection) => {
        if (!state.selectedCollabId) return null;
        const doc = await db.collection(collection).doc(state.selectedCollabId).get();
        return doc.exists ? doc.data() : null;
    },

    createCollab: async () => {
        // Simples prompt para MVP. Ideal seria um Modal.
        const nome = prompt("Nome do Colaborador:");
        const diretoria = prompt("Diretoria (ex: Diretoria Roque):");
        if(nome && diretoria) {
            await db.collection('colaboradores').add({
                nome, diretoria, createdAt: firebase.firestore.FieldValue.serverTimestamp()
            });
            await data.loadCollaborators();
        }
    }
};

// --- LÓGICA DE INTERFACE (UI) ---
const ui = {
    setupUserUI: () => {
        document.getElementById('user-name').innerText = state.user.nome;
        document.getElementById('user-role').innerText = state.user.role === 'admin' ? 'Gerente RH' : state.user.diretoria;
        
        // Mostrar botões admin
        if(state.user.role === 'admin') {
            document.querySelectorAll('.admin-only').forEach(el => el.style.display = 'inline-block');
        }
    },
    
    populateCollabSelect: () => {
        const sel = document.getElementById('collab-select');
        sel.innerHTML = '<option value="">Selecione um colaborador...</option>';
        state.collaborators.forEach(c => {
            const opt = document.createElement('option');
            opt.value = c.id;
            opt.innerText = c.nome + (state.user.role === 'admin' ? ` (${c.diretoria})` : '');
            sel.appendChild(opt);
        });
        
        sel.addEventListener('change', (e) => {
            state.selectedCollabId = e.target.value;
            app.render(); // Re-renderiza a aba atual com os dados do novo colab
        });
    },

    modalNewCollab: () => data.createCollab(),
    
    // Componente de Abas Internas (Guia, Entrada, Resultado)
    renderTabsHeader: () => {
        return `
            <div class="tabs">
                <button class="tab-btn ${state.currentTab === 'guia' ? 'active' : ''}" onclick="app.setTab('guia')">Guia do Modelo</button>
                ${state.user.role === 'admin' ? `<button class="tab-btn ${state.currentTab === 'entrada' ? 'active' : ''}" onclick="app.setTab('entrada')">Entrada de Dados (RH)</button>` : ''}
                <button class="tab-btn ${state.currentTab === 'resultados' ? 'active' : ''}" onclick="app.setTab('resultados')">Resultados & Planos</button>
            </div>
        `;
    },

    commonInputFields: () => {
        const colab = state.collaborators.find(c => c.id === state.selectedCollabId);
        return `
            <label>Nome do Diretor (Avaliador)</label>
            <input type="text" id="input-director-name" value="${state.user.nome}" placeholder="Nome do Diretor">
            <label>Diretoria (Automático)</label>
            <input type="text" disabled value="${colab ? colab.diretoria : ''}">
        `;
    }
};

// --- CONTROLADOR PRINCIPAL (App Logic) ---
const app = {
    navTo: (chapter) => {
        state.currentChapter = chapter;
        state.currentTab = 'guia'; // Reset para guia ao mudar de capítulo
        // Atualizar menu visual
        document.querySelectorAll('.menu li').forEach(li => li.classList.remove('active'));
        // (Lógica simples de achar o index, num sistema real seria por ID)
        app.render();
    },

    setTab: (tabName) => {
        state.currentTab = tabName;
        app.render();
    },

    render: async () => {
        const content = document.getElementById('dynamic-content');
        const title = document.getElementById('page-title');
        
        content.innerHTML = '<p>Carregando...</p>';

        // Renderização baseada no capítulo
        switch(state.currentChapter) {
            case 'intro':
                title.innerText = "Introdução";
                content.innerHTML = renderIntro();
                break;
            case 'cap1':
                title.innerText = "Capítulo 1: Estilo de Comunicação";
                content.innerHTML = await renderCap1();
                break;
            case 'cap2':
                title.innerText = "Capítulo 2: Avaliação 360º";
                content.innerHTML = await renderCap2();
                break;
            case 'cap3':
                title.innerText = "Capítulo 3: Diagnóstico 3C's";
                content.innerHTML = await renderCap3();
                break;
            case 'cap4':
                title.innerText = "Capítulo 4: Posicionamento";
                content.innerHTML = await renderCap4();
                break;
            case 'conclusao':
                title.innerText = "Conclusão e Checklist";
                content.innerHTML = renderConclusao();
                break;
        }
    }
};

// --- RENDERIZADORES DE CAPÍTULO (Conteúdo & Lógica DO) ---

function renderIntro() {
    return `
        <div class="card">
            <h3>Bem-vindo ao ETIS</h3>
            <p>A gestão baseada em dados não é apenas sobre números financeiros, é sobre <strong>capital humano</strong>. O ETIS transforma percepções subjetivas em planos de ação objetivos.</p>
            <br>
            <h4>Como usar:</h4>
            <ol style="margin-left:20px; margin-top:10px; line-height:1.6">
                <li><strong>Selecione o Colaborador</strong> no topo da tela.</li>
                <li><strong>RH preenche os dados</strong> nas abas de "Entrada de Dados".</li>
                <li><strong>Diretores analisam</strong> a aba "Resultados" e executam o plano gerado.</li>
            </ol>
        </div>
    `;
}

// CAPÍTULO 1: COMUNICAÇÃO
async function renderCap1() {
    let html = ui.renderTabsHeader();

    if (state.currentTab === 'guia') {
        html += `
            <div class="card">
                <h3>Modelo Stanford GSB</h3>
                <p>A comunicação eficaz adapta-se ao ouvinte. Identificamos 4 estilos:</p>
                <ul>
                    <li><strong>Analítico:</strong> Focado em dados, lógica e processos. Pode parecer frio.</li>
                    <li><strong>Expressivo:</strong> Focado em ideias, visão e energia. Pode ser desorganizado.</li>
                    <li><strong>Apoiador:</strong> Focado em relacionamentos e harmonia. Evita conflitos.</li>
                    <li><strong>Conciliador (Driver):</strong> Focado em resultados e rapidez. Pode ser autoritário.</li>
                </ul>
            </div>
        `;
    } else if (state.currentTab === 'entrada') {
        html += `
            <div class="card">
                ${ui.commonInputFields()}
                <label>Estilo Predominante</label>
                <select id="c1-pred"><option>Analítico</option><option>Expressivo</option><option>Apoiador</option><option>Diretivo</option></select>
                <label>Estilo Sob Pressão</label>
                <select id="c1-pressao"><option>Analítico</option><option>Expressivo</option><option>Apoiador</option><option>Diretivo</option></select>
                <button onclick="saveCap1()">Salvar Avaliação</button>
            </div>
        `;
    } else if (state.currentTab === 'resultados') {
        const dataRes = await data.getAssessment('avaliacoes_comunicacao');
        if (!dataRes) return html + '<p>Sem dados cadastrados.</p>';

        // Lógica do Plano Automático (DO)
        const plans = {
            'Analítico': { 
                dev: 'Tendência a travar na análise (paralisia) ou se isolar.',
                action7: ['Validar dados apenas 1x antes de falar', 'Expressar sentimento em 1 reunião', 'Não interromper brainstorms'],
                phrase: '"Entendo os dados, mas qual é o impacto nas pessoas?"'
            },
            'Expressivo': {
                dev: 'Tendência a explodir ou perder o foco detalhado.',
                action7: ['Escrever pauta antes de falar', 'Ouvir 2 min sem interromper', 'Anotar detalhes técnicos'],
                phrase: '"A ideia é ótima. Qual o primeiro passo concreto?"'
            },
            'Diretivo': {
                dev: 'Tendência a atropelar e ser agressivo.',
                action7: ['Perguntar "O que você acha?" 3x ao dia', 'Esperar o outro terminar a frase', 'Elogiar em público'],
                phrase: '"Vamos fazer rápido, mas juntos."'
            },
            'Apoiador': {
                dev: 'Tendência a ceder para evitar conflito (passividade).',
                action7: ['Dizer "Não" para uma demanda baixa prioridade', 'Defender um ponto de vista contrário', 'Definir prazo claro'],
                phrase: '"Eu valorizo nossa relação, por isso preciso ser honesto sobre este problema."'
            }
        };

        const plan = plans[dataRes.sobPressao] || plans['Analítico'];

        html += `
            <div class="card">
                <h3>Diagnóstico</h3>
                <p><strong>Predominante:</strong> ${dataRes.predominante}</p>
                <p><strong>Sob Pressão:</strong> <span class="text-green">${dataRes.sobPressao}</span></p>
            </div>
            <div class="card">
                <h3>Plano de Ação (Foco: Gestão da Pressão)</h3>
                <div class="plan-box">
                    <p><strong>Ponto de Risco:</strong> ${plan.dev}</p>
                    <p><strong>Frase Guia:</strong> <em>${plan.phrase}</em></p>
                    <hr style="border:0; border-top:1px solid #333; margin:10px 0">
                    <strong>Ações (7 dias):</strong>
                    <ul>
                        ${plan.action7.map(a => `<li>${a}</li>`).join('')}
                    </ul>
                </div>
            </div>
        `;
    }
    return html;
}
window.saveCap1 = () => {
    data.saveAssessment('avaliacoes_comunicacao', {
        predominante: document.getElementById('c1-pred').value,
        sobPressao: document.getElementById('c1-pressao').value
    });
};

// CAPÍTULO 2: 360 GRAUS
async function renderCap2() {
    let html = ui.renderTabsHeader();
    const competencias = [
        "Comunicação Clara", "Colaboração", "Transparência & Integridade",
        "Suporte & Disponibilidade", "Influência Positiva", "Gestão de Conflitos",
        "Maturidade Emocional", "Confiabilidade"
    ];

    if (state.currentTab === 'guia') {
        html += `<div class="card"><h3>Modelo 360º (Harvard)</h3><p>Compare a autoimagem com a percepção dos pares.</p></div>`;
    } else if (state.currentTab === 'entrada') {
        let inputs = competencias.map((c, i) => `
            <div style="margin-bottom:15px; border-bottom:1px solid #333; padding-bottom:10px;">
                <strong>${c}</strong><br>
                <div style="display:flex; gap:10px;">
                    <input type="number" step="0.1" placeholder="Auto (1-5)" id="c2-auto-${i}">
                    <input type="number" step="0.1" placeholder="Pares (1-5)" id="c2-pares-${i}">
                </div>
            </div>
        `).join('');
        html += `<div class="card">${ui.commonInputFields()} ${inputs} <button onclick="saveCap2()">Salvar 360</button></div>`;
    } else if (state.currentTab === 'resultados') {
        const res = await data.getAssessment('avaliacoes_360');
        if(!res) return html + '<p>Sem dados.</p>';

        let tableRows = competencias.map((c, i) => {
            const auto = res.auto[i];
            const pares = res.pares[i];
            const gap = (pares - auto).toFixed(1);
            const statusClass = pares < 3.0 ? 'risk-high' : (pares < 4.0 ? 'risk-med' : 'text-green');
            return `<tr><td>${c}</td><td>${auto}</td><td class="${statusClass}"><strong>${pares}</strong></td><td>${gap}</td></tr>`;
        }).join('');

        // Gerar Planos Automáticos para notas < 3.0
        let actionPlans = competencias.map((c, i) => {
            if (res.pares[i] < 3.0) {
                return `
                <div class="plan-box">
                    <strong>Competência Crítica: ${c} (Nota: ${res.pares[i]})</strong>
                    <p>Diagnóstico: Percepção externa negativa impactando confiança.</p>
                    <ul>
                        <li>Ação Imediata: Pedir feedback específico para 2 pares sobre ${c}.</li>
                        <li>Ritual: Estabelecer check-in semanal focado apenas neste tema.</li>
                    </ul>
                </div>`;
            }
            return '';
        }).join('');

        if(actionPlans === '') actionPlans = '<p class="text-green">Nenhuma competência crítica (< 3.0). Foco em manutenção.</p>';

        html += `
            <div class="card">
                <h3>Matriz de Gaps</h3>
                <table class="data-table">
                    <tr><th>Competência</th><th>Auto</th><th>Pares</th><th>Gap</th></tr>
                    ${tableRows}
                </table>
            </div>
            <div class="card">
                <h3>Plano de Recuperação (Itens < 3.0)</h3>
                ${actionPlans}
            </div>
        `;
    }
    return html;
}
window.saveCap2 = () => {
    let auto = [], pares = [];
    for(let i=0; i<8; i++) {
        auto.push(parseFloat(document.getElementById(`c2-auto-${i}`).value) || 0);
        pares.push(parseFloat(document.getElementById(`c2-pares-${i}`).value) || 0);
    }
    data.saveAssessment('avaliacoes_360', { auto, pares });
};

// CAPÍTULO 3: 3C's
async function renderCap3() {
    let html = ui.renderTabsHeader();
    if(state.currentTab === 'entrada') {
        html += `
            <div class="card">
                ${ui.commonInputFields()}
                <label>Pilar Mais Forte</label>
                <select id="c3-forte"><option>Competência</option><option>Coerência</option><option>Conexão/Comunicação</option></select>
                <label>Pilar Mais Fraco</label>
                <select id="c3-fraco"><option>Competência</option><option>Coerência</option><option>Conexão/Comunicação</option></select>
                <button onclick="saveCap3()">Salvar 3C's</button>
            </div>
        `;
    } else if (state.currentTab === 'resultados') {
        const res = await data.getAssessment('avaliacoes_3cs');
        if(!res) return html + '<p>Sem dados.</p>';

        const plans = {
            'Competência': { action: ['Certificação técnica rápida', 'Mentoria com especialista técnico'], script: 'Preciso entregar com excelência técnica.' },
            'Coerência': { action: ['Cumprir 100% dos horários', 'Não prometer o que não pode entregar'], script: 'Minha palavra é meu contrato.' },
            'Conexão/Comunicação': { action: ['Almoçar com time sem falar de trabalho', 'Ouvir ativa'], script: 'Estamos juntos nessa missão.' }
        };
        const p = plans[res.fraco] || plans['Competência'];

        html += `
            <div class="card">
                <h3>Diagnóstico 3C's</h3>
                <p>Fortaleza: <strong>${res.forte}</strong> | Ponto Cego: <strong class="risk-high">${res.fraco}</strong></p>
                <div class="plan-box">
                    <h4>Plano de 7 Dias: Recuperar ${res.fraco}</h4>
                    <ul>${p.action.map(x => `<li>${x}</li>`).join('')}</ul>
                    <small>Script: "${p.script}"</small>
                </div>
            </div>
        `;
    } else {
        html += `<div class="card"><h3>Os 3 C's da Confiança</h3><p>Competência (saber fazer), Coerência (alinhar fala e ação), Conexão (importar-se).</p></div>`;
    }
    return html;
}
window.saveCap3 = () => {
    data.saveAssessment('avaliacoes_3cs', {
        forte: document.getElementById('c3-forte').value,
        fraco: document.getElementById('c3-fraco').value
    });
}

// CAPÍTULO 4: POSICIONAMENTO
async function renderCap4() {
    let html = ui.renderTabsHeader();
    if (state.currentTab === 'entrada') {
        html += `
            <div class="card">
                ${ui.commonInputFields()}
                <label>Diagnóstico Final</label>
                <select id="c4-perfil"><option>Mais Chefe</option><option>Mais Líder</option></select>
                <button onclick="saveCap4()">Salvar</button>
            </div>
        `;
    } else if (state.currentTab === 'resultados') {
        const res = await data.getAssessment('avaliacoes_posicionamento');
        if(!res) return html + '<p>Sem dados.</p>';
        
        const isBoss = res.perfil === 'Mais Chefe';
        html += `
            <div class="card">
                <h3>Diagnóstico de Posicionamento</h3>
                <h2 class="${isBoss ? 'risk-high' : 'text-green'}">${res.perfil}</h2>
                <div class="plan-box">
                    <h4>${isBoss ? 'Plano de Migração (Neutro -> Influência)' : 'Plano de Consolidação'}</h4>
                    <ul>
                        <li>${isBoss ? 'Substituir "Eu quero" por "Nós precisamos"' : 'Mentorar um sucessor'}</li>
                        <li>${isBoss ? 'Perguntar "Por quê?" antes de dar ordem' : 'Delegar autoridade, não apenas tarefa'}</li>
                        <li>${isBoss ? 'Ritual: Feedback positivo público semanal' : 'Ritual: Visão estratégica mensal'}</li>
                    </ul>
                </div>
            </div>
        `;
    } else {
        html += `<div class="card"><h3>Chefe vs Líder</h3><p>O chefe impulsiona pelo medo/autoridade. O líder impulsiona pela influência/inspiração.</p></div>`;
    }
    return html;
}
window.saveCap4 = () => {
    data.saveAssessment('avaliacoes_posicionamento', { perfil: document.getElementById('c4-perfil').value });
}

function renderConclusao() {
    return `
        <div class="card">
            <h3>Checklist Mensal do Diretor</h3>
            <ul style="list-style-type: none;">
                <li><input type="checkbox"> Revisou os 4 capítulos do colaborador?</li>
                <li><input type="checkbox"> Escolheu <strong>apenas 1</strong> plano prioritário para o mês?</li>
                <li><input type="checkbox"> Agendou a reunião de feedback (1:1)?</li>
                <li><input type="checkbox"> Definiu a métrica de sucesso?</li>
            </ul>
            <br>
            <button class="btn-small" onclick="window.print()">Imprimir Relatório</button>
        </div>
    `;
}

// Iniciar
auth.init();



