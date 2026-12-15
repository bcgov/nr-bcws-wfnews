package ca.bc.gov.nrs.wfnews.api.rest.v1.jersey;

import java.util.stream.Collectors;
import java.util.stream.Stream;

import jakarta.servlet.ServletConfig;
import jakarta.ws.rs.core.Context;

import org.glassfish.jersey.media.multipart.MultiPartFeature;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import ca.bc.gov.nrs.wfnews.api.rest.v1.endpoints.impl.AppVersionPolicyEndpointImpl;
import ca.bc.gov.nrs.wfnews.api.rest.v1.endpoints.impl.AttachmentsEndpointImpl;
import ca.bc.gov.nrs.wfnews.api.rest.v1.endpoints.impl.AttachmentsListEndpointImpl;
import ca.bc.gov.nrs.wfnews.api.rest.v1.endpoints.impl.ExternalUriEndpointImpl;
import ca.bc.gov.nrs.wfnews.api.rest.v1.endpoints.impl.MailEndpointImpl;
import ca.bc.gov.nrs.wfnews.api.rest.v1.endpoints.impl.PublicAppVersionPolicyEndpointImpl;
import ca.bc.gov.nrs.wfnews.api.rest.v1.endpoints.impl.PublicExternalUriEndpointImpl;
import ca.bc.gov.nrs.wfnews.api.rest.v1.endpoints.impl.PublicPublishedIncidentEndpointImpl;
import ca.bc.gov.nrs.wfnews.api.rest.v1.endpoints.impl.PublicSituationReportEndpointImpl;
import ca.bc.gov.nrs.wfnews.api.rest.v1.endpoints.impl.PublishedIncidentEndpointImpl;
import ca.bc.gov.nrs.wfnews.api.rest.v1.endpoints.impl.SituationReportEndpointImpl;
import ca.bc.gov.nrs.wfnews.api.rest.v1.endpoints.impl.StatisticsEndpointImpl;
import ca.bc.gov.nrs.wfnews.api.rest.v1.endpoints.impl.TopLevelEndpointsImpl;
import ca.bc.gov.nrs.wfone.common.rest.endpoints.jersey.JerseyResourceConfig;
import io.swagger.v3.jaxrs2.integration.JaxrsOpenApiContextBuilder;
import io.swagger.v3.jaxrs2.integration.resources.AcceptHeaderOpenApiResource;
import io.swagger.v3.jaxrs2.integration.resources.OpenApiResource;
import io.swagger.v3.oas.integration.OpenApiConfigurationException;
import io.swagger.v3.oas.integration.SwaggerConfiguration;

public class JerseyApplication extends JerseyResourceConfig {

	private static final Logger logger = LoggerFactory.getLogger(JerseyApplication.class);

	/**
	 * Register JAX-RS application components.
	 */
	public JerseyApplication(@Context ServletConfig servletConfig) {
		super();

		logger.debug("<JerseyApplication");
		
		register(MultiPartFeature.class);
		register(TopLevelEndpointsImpl.class);
		register(OpenApiResource.class);
		register(AcceptHeaderOpenApiResource.class);
		register(PublishedIncidentEndpointImpl.class);
		register(PublicPublishedIncidentEndpointImpl.class);
		register(ExternalUriEndpointImpl.class);
		register(PublicExternalUriEndpointImpl.class);
		register(AttachmentsListEndpointImpl.class);
		register(AttachmentsEndpointImpl.class);
		register(MailEndpointImpl.class);
		register(SituationReportEndpointImpl.class);
		register(PublicSituationReportEndpointImpl.class);
		register(AppVersionPolicyEndpointImpl.class);
		register(PublicAppVersionPolicyEndpointImpl.class);
		register(StatisticsEndpointImpl.class);
		register(GZIPWriterInterceptor.class);
		//EncodingFilter.enableFor(this, GZipEncoder.class);

		SwaggerConfiguration oasConfig = new SwaggerConfiguration()
			.prettyPrint(Boolean.TRUE)
			.resourcePackages(
				Stream.of(
					"ca.bc.gov.nrs.wfone.api.rest.v1.endpoints",
					"ca.bc.gov.nrs.wfone.common.api.rest.code.endpoints",
					"ca.bc.gov.nrs.wfone.common.rest.endpoints"
				).collect(Collectors.toSet()));


        try {
            new JaxrsOpenApiContextBuilder<JaxrsOpenApiContextBuilder<?>>()
                    .servletConfig(servletConfig)
                    .application(this)
                    .openApiConfiguration(oasConfig)
                    .buildContext(true);
        } catch (OpenApiConfigurationException e) {
            throw new RuntimeException(e.getMessage(), e);
        }

		logger.debug(">JerseyApplication");
	}
}
