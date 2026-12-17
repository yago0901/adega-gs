import type { Metadata } from "next";
import {
  PublicPage,
  PublicSection,
} from "@/components/legal/public-page";

export const metadata: Metadata = {
  title: "Serviços | Adega GS",
  description:
    "O que o sistema Adega GS faz e por que pede acesso ao Google Drive e ao envio de e-mail.",
};

export default function PublicServicesPage() {
  return (
    <PublicPage title="Serviços">
      <p>
        O Adega GS é o sistema interno de gestão da Adega GS. Ele não é um
        serviço aberto ao público: só funcionários autorizados entram, com
        usuário e senha, em{" "}
        <span className="text-white">https://adega-gs-ayrosa.vercel.app</span>.
      </p>

      <PublicSection title="O que a loja faz no sistema">
        <ul className="list-disc space-y-1 pl-5">
          <li>frente de caixa, vendas e recebimentos;</li>
          <li>cadastro de produtos, preços e estoque;</li>
          <li>clientes, endereços de entrega e controle de fiado;</li>
          <li>entregas e motoboys;</li>
          <li>funcionários e permissões de acesso;</li>
          <li>consulta de histórico e movimentação financeira da loja.</li>
        </ul>
        <p>
          Cada pessoa vê somente os módulos que a administração liberou para o
          seu usuário.
        </p>
      </PublicSection>

      <PublicSection title="Conexão com o Google">
        <p>
          Um administrador pode conectar uma conta Google em Preferências. Essa
          conexão serve a dois recursos, e a nenhum outro:
        </p>
        <ul className="list-disc space-y-1 pl-5">
          <li>
            <span className="text-white">Cópia de segurança.</span> O sistema
            grava arquivos de backup na pasta &quot;Backups Adega GS&quot;,
            criada por ele no Google Drive dessa conta, e apaga backups antigos
            que ele mesmo gerou. Não abre os outros arquivos do Drive.
          </li>
          <li>
            <span className="text-white">E-mail operacional.</span> O sistema
            envia mensagens da loja por essa conta, como o link para um
            funcionário redefinir a senha. Não lê a caixa de entrada.
          </li>
        </ul>
        <p>
          A autorização é feita na tela do Google, pode ser desfeita em
          Preferências e também em{" "}
          <a
            href="https://myaccount.google.com/permissions"
            className="text-emerald-400 hover:underline"
            rel="noopener noreferrer"
            target="_blank"
          >
            myaccount.google.com/permissions
          </a>
          . O tratamento desses dados está na{" "}
          <a
            href="/privacy-policy"
            className="text-emerald-400 hover:underline"
          >
            política de privacidade
          </a>
          .
        </p>
      </PublicSection>

      <PublicSection title="Quem pode usar">
        <p>
          O uso é limitado à equipe da Adega GS. Não há plano para outras
          empresas, não há anúncios e os dados da conta Google não são
          repassados para publicidade.
        </p>
        <p>
          Dúvidas sobre o sistema:{" "}
          <a
            href="mailto:oficialadegags@gmail.com"
            className="text-emerald-400 hover:underline"
          >
            oficialadegags@gmail.com
          </a>
          .
        </p>
      </PublicSection>
    </PublicPage>
  );
}
