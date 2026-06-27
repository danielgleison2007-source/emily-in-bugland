# 🧫 AntiBióticos — Emily in Bugland

Jogo educativo multiplayer de antibióticos para medicina.

## 🚀 Deploy em 5 minutos no Vercel

### Pré-requisitos
- Conta no [vercel.com](https://vercel.com) (gratuita)
- Conta no [github.com](https://github.com) (gratuita)

### Passo a passo

**1. Suba o projeto no GitHub**
```bash
# Instale o git se não tiver
# Abra o terminal nesta pasta e execute:
git init
git add .
git commit -m "primeiro commit"
git branch -M main
# Crie um repositório em github.com e depois:
git remote add origin https://github.com/SEU_USUARIO/emily-in-bugland.git
git push -u origin main
```

**2. Deploy no Vercel**
1. Acesse [vercel.com](https://vercel.com)
2. Clique em **"Add New Project"**
3. Importe o repositório do GitHub
4. Clique em **"Deploy"** — pronto!
5. O Vercel vai gerar um link tipo `emily-in-bugland.vercel.app`

**3. Compartilhe o link!**
- Cada jogador abre o link no celular
- Um cria a sala, compartilha o código de 5 letras
- Os outros entram com o código

## 🎮 Como Jogar

1. Um jogador cria a sala e compartilha o código (ex: **AB3XY**)
2. Os outros digitam o código para entrar
3. O dono clica em "Iniciar Jogo"
4. Cada um joga no próprio celular:
   - **Passo 1**: Escolhe a síndrome clínica
   - **Passo 2**: Identifica o agente típico
   - **Passo 3**: Escolhe o antibiótico
5. Todos veem o placar em tempo real
6. Pode trocar cartas: ATB (1x nos passos 1 ou 3) e Síndrome (1x no passo 1)

## 📊 Pontuação

| Situação | Pontos |
|---|---|
| Agente típico | +2 |
| Agente possível | +1 |
| Agente errado | -1 |
| ATB 1ª linha | +3 |
| ATB cobre | +2 |
| ATB alternativo | +1 |
| ATB correto + tóxico | +1 |
| ATB errado | -1 |
| ATB errado + tóxico | -3 |
| Broad spectrum desnecessário | -1 |
| Errado para gestante | -2 |
| Combinação sinérgica | +2 |

## 🔧 Desenvolvimento local

```bash
npm install
npm start
```
