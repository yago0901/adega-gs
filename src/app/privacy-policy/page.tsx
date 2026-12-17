import type { Metadata } from "next";
import {
  PublicPage,
  PublicSection,
} from "@/components/legal/public-page";

export const metadata: Metadata = {
  title: "Política de privacidade | Adega GS",
  description:
    "Como a Adega GS trata dados de funcionários, clientes e da conta Google usada em backups e e-mails.",
};

export default function PrivacyPolicyPage() {
  return (
    <PublicPage title="Política de privacidade">
      <p>
        Esta política descreve como o sistema Adega GS, operado pela Adega GS,
        trata dados pessoais. O sistema é de uso interno da loja, disponível em{" "}
        <span className="text-white">https://adega-gs-ayrosa.vercel.app</span>.
      </p>

      <PublicSection title="Quem é responsável">
        <p>
          A Adega GS é a controladora dos dados tratados neste sistema. Para
          pedidos sobre privacidade, escreva para{" "}
          <a
            href="mailto:oficialadegags@gmail.com"
            className="text-emerald-400 hover:underline"
          >
            oficialadegags@gmail.com
          </a>
          .
        </p>
      </PublicSection>

      <PublicSection title="A quem esta política se aplica">
        <p>O sistema trata dados de:</p>
        <ul className="list-disc space-y-1 pl-5">
          <li>funcionários e administradores que acessam o sistema;</li>
          <li>clientes cadastrados para venda, entrega e conta fiado;</li>
          <li>
            a conta Google que um administrador conecta para cópia de segurança
            e envio de e-mail.
          </li>
        </ul>
        <p>
          O acesso ao sistema é restrito a pessoas autorizadas pela loja. Não
          há cadastro público de consumidores.
        </p>
      </PublicSection>

      <PublicSection title="Dados que o sistema guarda">
        <p>Conforme o uso da loja, o sistema pode guardar:</p>
        <ul className="list-disc space-y-1 pl-5">
          <li>
            contas de acesso: nome, nome de usuário, e-mail, senha protegida
            por hash, permissões e sessões;
          </li>
          <li>
            clientes: nome, telefone, endereços de entrega e movimentação de
            fiado;
          </li>
          <li>
            operação da loja: produtos, estoque, vendas, pagamentos, entregas,
            motoboys e movimentação de caixa.
          </li>
        </ul>
      </PublicSection>

      <PublicSection title="Uso da conta Google">
        <p>
          A conexão com o Google é opcional e só acontece quando um
          administrador autoriza, na tela de Preferências. O Adega GS pede
          apenas estas permissões:
        </p>
        <ul className="list-disc space-y-1 pl-5">
          <li>
            <span className="text-white">E-mail da conta</span> — para mostrar
            qual conta Google está vinculada;
          </li>
          <li>
            <span className="text-white">Arquivos do Drive criados pelo app</span>{" "}
            (<span className="text-gray-400">drive.file</span>) — para criar e
            atualizar a pasta &quot;Backups Adega GS&quot; e os arquivos de
            cópia de segurança gerados pelo próprio sistema. O app não lê os
            demais arquivos do Drive;
          </li>
          <li>
            <span className="text-white">Envio de e-mail</span> (
            <span className="text-gray-400">gmail.send</span>) — para enviar
            mensagens operacionais em nome da loja, como o link de redefinição
            de senha de um funcionário. O app não lê a caixa de entrada, não
            altera mensagens e não acessa contatos.
          </li>
        </ul>
        <p>
          O token de atualização fica armazenado de forma criptografada e é
          usado somente para repetir essas operações. A loja pode desconectar a
          conta em Preferências. O acesso também pode ser revogado em{" "}
          <a
            href="https://myaccount.google.com/permissions"
            className="text-emerald-400 hover:underline"
            rel="noopener noreferrer"
            target="_blank"
          >
            myaccount.google.com/permissions
          </a>
          .
        </p>
        <p>
          O uso e a transferência de informações recebidas das APIs do Google
          seguem a{" "}
          <a
            href="https://developers.google.com/terms/api-services-user-data-policy"
            className="text-emerald-400 hover:underline"
            rel="noopener noreferrer"
            target="_blank"
          >
            Política de Dados do Usuário dos Serviços de API do Google
          </a>
          , inclusive os requisitos de Uso Limitado. Esses dados não são
          vendidos, não são usados para publicidade e não são usados para
          treinar modelos de inteligência artificial. Não são compartilhados
          com terceiros, exceto quando necessário para operar o próprio sistema
          ou para cumprir obrigação legal.
        </p>
      </PublicSection>

      <PublicSection title="Para que os dados são usados">
        <ul className="list-disc space-y-1 pl-5">
          <li>registrar vendas, estoque, entregas e contas da loja;</li>
          <li>autenticar funcionários e recuperar o acesso à conta;</li>
          <li>
            guardar cópias de segurança no Google Drive da conta conectada;
          </li>
          <li>enviar e-mails operacionais solicitados pela loja;</li>
          <li>cumprir obrigações legais e proteger o sistema contra abuso.</li>
        </ul>
      </PublicSection>

      <PublicSection title="Com quem os dados podem ser compartilhados">
        <p>
          Os dados ficam na infraestrutura usada para hospedar o sistema e o
          banco de dados. Cópias de segurança vão para o Google Drive da conta
          que a loja conectou. E-mails operacionais saem pela conta Gmail
          conectada ou, se ela não estiver disponível, por um serviço de envio
          configurado pela loja. Prestadores de hospedagem e de e-mail tratam
          os dados apenas para executar o serviço. Não há venda de dados.
        </p>
      </PublicSection>

      <PublicSection title="Por quanto tempo os dados ficam guardados">
        <p>
          Dados de operação, clientes e funcionários permanecem enquanto a
          conta ou o cadastro existir e pelo período necessário à operação da
          loja e a obrigações legais. Cópias no Drive seguem a retenção feita
          pelo próprio backup: o sistema mantém o arquivo mais recente de cada
          mês e remove os anteriores que ele mesmo criou. Sessões de login
          expiram. Ao desconectar o Google, o token deixa de ser usado.
        </p>
      </PublicSection>

      <PublicSection title="Segurança">
        <p>
          O acesso exige usuário e senha. Senhas não são armazenadas em texto
          puro. O token do Google é criptografado. Cada funcionário vê apenas
          os módulos liberados para o seu perfil. Nenhum método de transmissão
          ou armazenamento é isento de risco; a loja adota medidas compatíveis
          com um sistema interno de gestão.
        </p>
      </PublicSection>

      <PublicSection title="Direitos do titular">
        <p>
          Nos termos da Lei Geral de Proteção de Dados (Lei nº 13.709/2018), o
          titular pode pedir confirmação de tratamento, acesso, correção,
          exclusão, informação sobre compartilhamento e revisão de decisões,
          quando aplicável. Pedidos devem ser enviados para{" "}
          <a
            href="mailto:oficialadegags@gmail.com"
            className="text-emerald-400 hover:underline"
          >
            oficialadegags@gmail.com
          </a>
          . Também é possível apresentar reclamação à Autoridade Nacional de
          Proteção de Dados.
        </p>
      </PublicSection>

      <PublicSection title="Alterações">
        <p>
          Esta política pode ser atualizada quando o sistema passar a tratar
          dados de outra forma. A data no topo da página indica a versão
          vigente. O uso continuado depois da atualização vale como ciência da
          nova versão.
        </p>
      </PublicSection>
    </PublicPage>
  );
}
