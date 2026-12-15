// Endereço da função "gerar" do Firebase (aparece no fim do "firebase deploy").
// Se o site for publicado no Firebase Hosting do mesmo projeto, pode deixar "/api/gerar".
//
// firebase: configuração do app Web, para o login. Pegue em
// Console do Firebase → Configurações do projeto → Seus apps → app Web → "Configuração do SDK".
// Esses valores não são segredo: identificam o projeto, e quem protege os dados é a função.
window.M3D = {
  apiUrl: "/api/gerar",
  firebase: {
    apiKey: "AIzaSyA2J7ohWYnh4UT9xSh6hKSMpQV8vhHOCGY",
    authDomain: "m3d-studio-app.firebaseapp.com",
    projectId: "m3d-studio-app",
    appId: "1:392045003157:web:e98dd04e8fdd5dc2b3b69c"
  }
};
